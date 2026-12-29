//! Everything that needs the video engine, an ffmpeg that comes with the app and runs as a program of its own.
//!
//! The page draws every frame itself, for the preview as well as for the finished film, so both look the same. Here
//! frames are only unpacked for it and packed again, and the sound is mixed.

use crate::{files, media, server};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{self, BufRead, BufReader, Read},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{Arc, Mutex, OnceLock, PoisonError},
};

const PROGRAM: &str = if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" };

fn engine() -> Command {
    static PLACE: OnceLock<PathBuf> = OnceLock::new();
    let place = PLACE.get_or_init(|| {
        if cfg!(feature = "testing") && let Some(own) = std::env::var_os("INGUN_ENGINE") {
            return own.into();
        }
        let own = std::env::current_exe().and_then(fs::canonicalize).ok().map(|p| p.with_file_name(PROGRAM));
        own.filter(|p| p.is_file()).unwrap_or_else(|| PROGRAM.into())
    });
    let mut c = Command::new(place);
    c.args(["-hide_banner", "-nostdin"]).stdin(Stdio::null());
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000); // CREATE_NO_WINDOW
    c
}

/// A name that ffmpeg takes for a file, whatever it looks like.
fn file(path: &Path) -> std::ffi::OsString {
    let mut name = std::ffi::OsString::from("file:");
    name.push(path);
    name
}

pub fn version() -> Option<String> {
    let out = engine().arg("-version").output().ok()?;
    String::from_utf8_lossy(&out.stdout).lines().next().map(str::to_owned)
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct Probe {
    pub w: u32,
    pub h: u32,
    pub seconds: f64,
    pub fps: f64,
    pub codec: String,
    pub sound: bool,
    pub taken: i64,
    pub place: Option<(f32, f32)>,
}

/// Reads what ffmpeg says about a file.
fn read_probe(text: &str) -> Probe {
    let mut p = Probe::default();
    let mut turned = false;
    for line in text.lines().map(str::trim) {
        if let Some(rest) = line.strip_prefix("Duration: ") {
            let parts: Vec<f64> = rest.split(',').next().unwrap_or_default().split(':').filter_map(|n| n.parse().ok()).collect();
            if let [h, m, s] = parts[..] {
                p.seconds = h * 3600.0 + m * 60.0 + s;
            }
        } else if line.starts_with("Stream #") && line.contains(": Audio: ") {
            p.sound = true;
        } else if line.starts_with("Stream #") && !line.contains("(attached pic)") && p.w == 0 && let Some((_, about)) = line.split_once(": Video: ") {
            p.codec = about.split([' ', ',']).next().unwrap_or_default().to_owned();
            let mut wide = 1.0;
            for part in about.split(", ") {
                if let Some((w, h)) = part.split(' ').next().unwrap_or_default().split_once('x') && let (Ok(w), Ok(h)) = (w.parse(), h.parse()) {
                    (p.w, p.h) = (w, h);
                    if let Some((a, b)) = part.split_once("SAR ").and_then(|(_, r)| r.split([' ', ']']).next()?.split_once(':')) && let (Ok(a), Ok(b)) = (a.parse::<f64>(), b.parse::<f64>()) && a > 0.0 && b > 0.0 {
                        wide = a / b;
                    }
                } else if let Some(n) = part.strip_suffix(" fps").or_else(|| part.strip_suffix(" tbr").filter(|_| p.fps == 0.0)) {
                    p.fps = n.trim_end_matches('k').parse().unwrap_or(0.0);
                }
            }
            p.w = (f64::from(p.w) * wide).round() as u32;
        } else if line.starts_with("displaymatrix") && let Some(angle) = line.split("rotation of ").nth(1).and_then(|r| r.split(' ').next()?.parse::<f64>().ok()) {
            turned = (angle.abs() - 90.0).abs() < 1.0 || (angle.abs() - 270.0).abs() < 1.0;
        } else if line.starts_with("creation_time") && p.taken == 0 {
            p.taken = line.split_once(": ").and_then(|(_, t)| media::moment(t)).unwrap_or(0);
        } else if line.starts_with("location") && p.place.is_none() && let Some((_, at)) = line.split_once(": ") {
            // "+13.7563+100.5018/"
            let at = at.trim_end_matches('/');
            if let Some(cut) = at.char_indices().skip(1).find(|(_, c)| matches!(c, '+' | '-')).map(|(i, _)| i) {
                let second = at[cut..].char_indices().skip(1).find(|(_, c)| matches!(c, '+' | '-')).map_or(at.len(), |(i, _)| cut + i);
                p.place = at[..cut].parse().ok().zip(at[cut..second].parse().ok());
            }
        }
    }
    if turned {
        (p.w, p.h) = (p.h, p.w);
    }
    p
}

pub fn probe(path: &Path) -> Result<Probe, String> {
    let out = engine().arg("-i").arg(file(path)).output().map_err(|e| format!("the video engine is missing: {e}"))?;
    let p = read_probe(&String::from_utf8_lossy(&out.stderr));
    if p.w == 0 && !p.sound { Err("neither picture nor sound in this file".into()) } else { Ok(p) }
}

/// One picture of a video, or of a kind of picture that only ffmpeg reads. Side 0 leaves the size.
pub fn still(path: &Path, at: f64, side: u32) -> Result<Vec<u8>, String> {
    let mut c = engine();
    c.args(["-v", "error"]);
    if at > 0.0 {
        c.args(["-ss", &format!("{at:.3}")]);
    }
    c.arg("-i").arg(file(path)).args(["-frames:v", "1", "-an"]);
    if side > 0 {
        c.args(["-vf", &format!("scale='if(gt(iw,ih),-2,{side})':'if(gt(iw,ih),{side},-2)'")]);
    }
    let out = c.args(["-f", "image2pipe", "-c:v", "png", "-compression_level", "1", "-"]).output().map_err(|e| e.to_string())?;
    if out.stdout.is_empty() { Err(String::from_utf8_lossy(&out.stderr).trim().to_owned()) } else { Ok(out.stdout) }
}

/// The picture that stands for a video. The very first frame is often black.
pub fn cover(path: &Path, side: u32) -> Result<Vec<u8>, String> {
    still(path, 1.0, side).or_else(|_| still(path, 0.0, side))
}

/// Pictures from the whole length, side by side, for the timeline.
pub fn strip(path: &Path, n: u32, seconds: f64) -> Result<Vec<u8>, String> {
    let n = n.clamp(1, 60);
    let kept = media::kept("strips", path, &n.to_string(), "jpg");
    if let Ok(data) = fs::read(&kept) {
        return Ok(data);
    }
    let mut c = engine();
    c.args(["-v", "error"]);
    if seconds > 40.0 {
        c.args(["-skip_frame", "nokey"]);
    }
    let filter = format!("fps={:.5},scale=96:54:force_original_aspect_ratio=increase,crop=96:54,tile={n}x1", f64::from(n) / seconds.max(0.1));
    let out = c.arg("-i").arg(file(path)).args(["-an", "-frames:v", "1", "-vf", &filter, "-f", "image2pipe", "-c:v", "mjpeg", "-q:v", "5", "-"]).output().map_err(|e| e.to_string())?;
    if out.stdout.is_empty() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_owned());
    }
    let _ = files::write(&kept, &out.stdout);
    Ok(out.stdout)
}

/// How loud a file is, fifty times a second.
pub fn peaks(path: &Path) -> Result<Vec<u8>, String> {
    let kept = media::kept("peaks", path, "", "bin");
    if let Ok(data) = fs::read(&kept) {
        return Ok(data);
    }
    let mut child = engine().args(["-v", "error", "-i"]).arg(file(path)).args(["-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"]).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|e| e.to_string())?;
    let mut input = BufReader::new(child.stdout.take().ok_or("no output")?);
    let (mut out, mut block) = (Vec::new(), [0; 320]);
    loop {
        let mut have = 0;
        while have < block.len() {
            match input.read(&mut block[have..]) {
                Ok(0) | Err(_) => break,
                Ok(n) => have += n,
            }
        }
        if have == 0 {
            break;
        }
        let top = block[..have].chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]]).unsigned_abs()).max().unwrap_or(0);
        out.push((top >> 7).min(255) as u8);
    }
    let _ = child.wait();
    let _ = files::write(&kept, &out);
    Ok(out)
}

/// Frames as plain colours, one after the other, until the page has enough and closes the connection.
pub fn frames(r: &server::Request) -> server::Answer {
    let (w, h) = (r.number("w") as u32, r.number("h") as u32);
    let (fps, speed) = (r.number("fps"), r.number("speed"));
    if !(2..=8192).contains(&w) || !(2..=8192).contains(&h) || !(1.0..=240.0).contains(&fps) || !(0.05..=32.0).contains(&speed) {
        return server::Answer::Error(400, "these numbers make no film".into());
    }
    let filter = format!("setpts=PTS/{speed:.5},fps={fps:.5}:start_time=0,scale={w}:{h}:flags=bicubic:out_range=full,format=rgba");
    let mut c = engine();
    c.args(["-v", "error", "-ss", &format!("{:.4}", r.number("start")), "-t", &format!("{:.4}", r.number("length") + 0.2), "-i"]).arg(file(Path::new(r.get("p"))));
    c.args(["-an", "-sn", "-vf", &filter, "-f", "rawvideo", "-"]).stdout(Stdio::piped()).stderr(Stdio::null());
    server::Answer::Stream(Box::new(move |out| {
        let mut child = c.spawn()?;
        let mut from = child.stdout.take().ok_or(io::ErrorKind::BrokenPipe)?;
        let mut block = vec![0; 1 << 20];
        let done = loop {
            match from.read(&mut block) {
                Ok(0) => break Ok(()),
                Ok(n) => {
                    if let Err(e) = out.write_all(&block[..n]) {
                        break Err(e);
                    }
                }
                Err(e) => break Err(e),
            }
        };
        let _ = child.kill();
        let _ = child.wait();
        done
    }))
}

/// A lighter copy for the preview, for videos the web engine of the system cannot play or only slowly.
pub fn proxy(path: &Path) -> Result<PathBuf, String> {
    // One at a time: the second request for the same file finds it finished.
    static ONE: Mutex<()> = Mutex::new(());
    let kept = media::kept("proxies", path, "", "mp4");
    if kept.is_file() {
        return Ok(kept);
    }
    let _one = ONE.lock().unwrap_or_else(PoisonError::into_inner);
    if kept.is_file() {
        return Ok(kept);
    }
    let whole = probe(path)?.seconds.max(0.1);
    fs::create_dir_all(kept.parent().ok_or("no folder")?).map_err(|e| e.to_string())?;
    let part = kept.with_extension("part");
    let mut child = engine()
        .args(["-v", "error", "-y", "-progress", "pipe:1", "-i"])
        .arg(file(path))
        .args(["-map", "0:v:0?", "-map", "0:a:0?", "-sn", "-vf", "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p"])
        .args(["-c:v", "libx264", "-preset", "ultrafast", "-crf", "25", "-g", "15", "-c:a", "aac", "-ac", "2", "-b:a", "160k", "-movflags", "+faststart", "-f", "mp4"])
        .arg(file(&part))
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    for line in BufReader::new(child.stdout.take().ok_or("no output")?).lines().map_while(Result::ok) {
        if let Some(us) = line.strip_prefix("out_time_us=").and_then(|n| n.parse::<f64>().ok()) {
            server::say("proxy", &json!({"path": path, "done": (us / 1e6 / whole).clamp(0.0, 1.0)}));
        }
    }
    let ended = child.wait().map_err(|e| e.to_string())?;
    if !ended.success() {
        let _ = fs::remove_file(&part);
        return Err("this video cannot be read".into());
    }
    fs::rename(&part, &kept).map_err(|e| e.to_string())?;
    Ok(kept)
}

// ---- The finished film ----

#[derive(Deserialize, Debug, Clone)]
struct Sound {
    path: PathBuf,
    /// Where it starts inside the file, and how much of the file is used.
    start: f64,
    length: f64,
    /// When it is heard in the film.
    at: f64,
    #[serde(default = "one")]
    speed: f64,
    #[serde(default = "one")]
    volume: f64,
    #[serde(default)]
    fade_in: f64,
    #[serde(default)]
    fade_out: f64,
}

fn one() -> f64 {
    1.0
}

#[derive(Deserialize, Debug)]
struct Film {
    path: PathBuf,
    w: u32,
    h: u32,
    fps: f64,
    /// 0 is best, 51 is worst.
    crf: u32,
    seconds: f64,
    #[serde(default)]
    sounds: Vec<Sound>,
}

struct Work {
    child: Child,
    input: Option<ChildStdin>,
    part: PathBuf,
    path: PathBuf,
    log: PathBuf,
    mix: Option<PathBuf>,
}

fn works() -> &'static Mutex<HashMap<String, Arc<Mutex<Work>>>> {
    static ALL: OnceLock<Mutex<HashMap<String, Arc<Mutex<Work>>>>> = OnceLock::new();
    ALL.get_or_init(Mutex::default)
}

/// The filters that put all sounds in their places.
fn mixing(sounds: &[Sound], seconds: f64) -> String {
    let mut graph = String::new();
    for (i, s) in sounds.iter().enumerate() {
        let speed = s.speed.clamp(0.05, 32.0);
        let long = s.length / speed;
        graph += &format!("[{i}:a:0]aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo");
        // Each step of atempo keeps the pitch and allows half speed at least.
        let mut left = speed;
        while left < 0.5 {
            graph += ",atempo=0.5";
            left /= 0.5;
        }
        if (left - 1.0).abs() > 1e-4 {
            graph += &format!(",atempo={left:.5}");
        }
        graph += &format!(",volume={:.4}", s.volume.clamp(0.0, 8.0));
        if s.fade_in > 0.0 {
            graph += &format!(",afade=t=in:d={:.3}", s.fade_in);
        }
        if s.fade_out > 0.0 {
            graph += &format!(",afade=t=out:st={:.3}:d={:.3}", (long - s.fade_out).max(0.0), s.fade_out);
        }
        graph += &format!(",adelay={}:all=1[s{i}];", (s.at.max(0.0) * 1000.0).round() as u64);
    }
    let names: String = (0..sounds.len()).map(|i| format!("[s{i}]")).collect();
    // The sum may be too loud. The limiter only touches those moments.
    graph + &format!("{names}amix=inputs={}:duration=longest:normalize=0,alimiter=limit=0.97:level=0,apad,atrim=0:{seconds:.4}[out]", sounds.len())
}

fn mix(sounds: &[Sound], seconds: f64, to: &Path) -> Result<bool, String> {
    let heard: Vec<Sound> = sounds.iter().filter(|s| s.volume > 0.0 && s.length > 0.0 && s.at < seconds && probe(&s.path).is_ok_and(|p| p.sound)).cloned().collect();
    if heard.is_empty() {
        return Ok(false);
    }
    let mut c = engine();
    c.args(["-v", "error", "-y"]);
    for s in &heard {
        c.args(["-ss", &format!("{:.4}", s.start), "-t", &format!("{:.4}", s.length), "-i"]).arg(file(&s.path));
    }
    let out = c.args(["-filter_complex", &mixing(&heard, seconds), "-map", "[out]", "-c:a", "pcm_s16le", "-f", "wav"]).arg(file(to)).output().map_err(|e| e.to_string())?;
    if out.status.success() { Ok(true) } else { Err(format!("the sound could not be mixed: {}", String::from_utf8_lossy(&out.stderr).trim())) }
}

/// Only the sound of a film, as a file of its own.
pub fn sound(question: &Value) -> Result<Value, String> {
    let path = PathBuf::from(question["path"].as_str().unwrap_or_default());
    let sounds: Vec<Sound> = serde_json::from_value(question["sounds"].clone()).map_err(|e| e.to_string())?;
    let wav = files::cache().join(format!("sound-{}.wav", std::process::id()));
    fs::create_dir_all(files::cache()).map_err(|e| e.to_string())?;
    if !mix(&sounds, question["seconds"].as_f64().unwrap_or(0.0), &wav)? {
        return Err("nothing to hear in this film".into());
    }
    let codec: &[&str] = match media::ending(&path).as_str() {
        "wav" => &["-c:a", "pcm_s16le"],
        "flac" => &["-c:a", "flac"],
        _ => &["-c:a", "aac", "-b:a", "256k"],
    };
    let path = files::free(&path);
    let done = engine().args(["-v", "error", "-i"]).arg(file(&wav)).args(codec).arg(file(&path)).status();
    let _ = fs::remove_file(&wav);
    match done {
        Ok(s) if s.success() => Ok(json!({"path": path})),
        _ => Err("the sound could not be written".into()),
    }
}

pub fn start(question: &Value) -> Result<Value, String> {
    let film: Film = serde_json::from_value(question.clone()).map_err(|e| e.to_string())?;
    if !(2..=8192).contains(&film.w) || !(2..=8192).contains(&film.h) || !(1.0..=240.0).contains(&film.fps) || film.w % 2 + film.h % 2 > 0 {
        return Err("these numbers make no film".into());
    }
    let end = media::ending(&film.path);
    let mut number = [0; 8];
    getrandom::fill(&mut number).map_err(|e| e.to_string())?;
    let id = format!("{:016x}", u64::from_ne_bytes(number));
    let folder = film.path.parent().ok_or("no folder")?;
    let part = folder.join(format!(".ingun-{id}.{end}"));
    fs::create_dir_all(files::cache()).map_err(|e| e.to_string())?;
    let (log, wav) = (files::cache().join(format!("film-{id}.log")), files::cache().join(format!("film-{id}.wav")));
    let heard = end != "gif" && mix(&film.sounds, film.seconds, &wav).inspect_err(|_| drop(fs::remove_file(&wav)))?;
    let mut c = engine();
    c.args(["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", &format!("{}x{}", film.w, film.h), "-r", &format!("{:.5}", film.fps), "-i", "pipe:0"]);
    if heard {
        c.arg("-i").arg(file(&wav)).args(["-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", "192k"]);
    }
    if end == "gif" {
        c.args(["-filter_complex", "split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", "-loop", "0"]);
    } else {
        c.args(["-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", &film.crf.min(51).to_string()]);
        c.args(["-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]);
        if end != "mkv" {
            c.args(["-movflags", "+faststart"]);
        }
    }
    let mut child = c.arg(file(&part)).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(File::create(&log).map_err(|e| e.to_string())?).spawn().map_err(|e| e.to_string())?;
    let input = child.stdin.take();
    let work = Work { child, input, part, path: film.path, log, mix: heard.then_some(wav) };
    works().lock().unwrap_or_else(PoisonError::into_inner).insert(id.clone(), Arc::new(Mutex::new(work)));
    Ok(json!({"id": id}))
}

/// One or more frames, in their order.
pub fn frame(id: &str, body: &mut dyn Read) -> Result<Value, String> {
    let work = works().lock().unwrap_or_else(PoisonError::into_inner).get(id).cloned().ok_or("this film is over")?;
    let mut work = work.lock().unwrap_or_else(PoisonError::into_inner);
    let sent = work.input.as_mut().ok_or("this film is over".to_owned()).and_then(|i| io::copy(body, i).map_err(|e| e.to_string()));
    match sent {
        Ok(_) => Ok(Value::Null),
        Err(e) => {
            let why = fs::read_to_string(&work.log).unwrap_or_default();
            Err(if why.trim().is_empty() { e } else { why.trim().chars().take(400).collect() })
        }
    }
}

pub fn finish(id: &str, keep: bool) -> Result<Value, String> {
    let work = works().lock().unwrap_or_else(PoisonError::into_inner).remove(id).ok_or("this film is over")?;
    let mut work = work.lock().unwrap_or_else(PoisonError::into_inner);
    drop(work.input.take());
    if !keep {
        let _ = work.child.kill();
    }
    let ended = work.child.wait().map_err(|e| e.to_string())?;
    let why = fs::read_to_string(&work.log).unwrap_or_default();
    let _ = fs::remove_file(&work.log);
    if let Some(wav) = &work.mix {
        let _ = fs::remove_file(wav);
    }
    if !keep || !ended.success() {
        let _ = fs::remove_file(&work.part);
        return if keep { Err(why.trim().chars().take(400).collect()) } else { Ok(Value::Null) };
    }
    let path = files::free(&work.path);
    fs::rename(&work.part, &path).map_err(|e| e.to_string())?;
    let size = path.metadata().map_or(0, |a| a.len());
    Ok(json!({"path": path, "size": size}))
}

/// Ends films that nobody will finish, when the app closes.
pub fn stop_all() {
    let ids: Vec<String> = works().lock().unwrap_or_else(PoisonError::into_inner).keys().cloned().collect();
    for id in ids {
        let _ = finish(&id, false);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_ffmpeg_says_is_understood() {
        let p = read_probe(
            "  Metadata:\n    creation_time   : 2026-12-28T11:20:27.000000Z\n    location        : +13.7563+100.5018/\n  Duration: 01:02:03.50, start: 0.000000, bitrate: 1 kb/s\n  Stream #0:0[0x1](und): Video: hevc (Main) (hvc1 / 0x31637668), yuv420p(tv, bt709), 1920x1080 [SAR 1:1 DAR 16:9], 4500 kb/s, 29.97 fps, 30 tbr, 600 tbn (default)\n      Side data:\n        displaymatrix: rotation of -90.00 degrees\n  Stream #0:1[0x2](und): Audio: aac (LC), 48000 Hz, stereo",
        );
        assert_eq!((p.w, p.h, p.seconds, p.fps, p.codec.as_str(), p.sound), (1080, 1920, 3723.5, 29.97, "hevc", true));
        assert_eq!(p.place, Some((13.7563, 100.5018)));
        assert!(p.taken > 1_700_000_000_000);
        let old = read_probe("Stream #0:0: Video: mpeg2video (Main), yuv420p(tv), 720x576 [SAR 16:15 DAR 4:3], 25 fps, 25 tbr\n");
        assert_eq!((old.w, old.h), (768, 576));
        let song = read_probe("Stream #0:0: Audio: mp3, 44100 Hz\nStream #0:1: Video: mjpeg, yuvj420p(pc), 500x500, 90k tbr, 90k tbn (attached pic)\n");
        assert!(song.sound && song.w == 0);
    }

    fn make(path: &Path, args: &[&str]) {
        assert!(engine().args(["-v", "error", "-y"]).args(args).arg(path).status().unwrap().success());
    }

    /// Needs an engine that can also make test pictures, which the small one of the app does as well.
    #[test]
    fn a_film_is_made_from_frames_and_sounds() {
        let f = std::env::temp_dir().join(format!("ingun-film-{}", std::process::id()));
        fs::create_dir_all(&f).unwrap();
        let clip = f.join("it's a clip, [1].mp4");
        make(&clip, &["-f", "lavfi", "-i", "testsrc=size=160x120:rate=30:duration=2", "-f", "lavfi", "-i", "sine=duration=2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
        let p = probe(&clip).unwrap();
        assert_eq!((p.w, p.h, p.sound), (160, 120, true));
        for end in ["mp4", "gif"] {
            let to = f.join(format!("out.{end}"));
            let id = start(&json!({"path": to, "w": 64, "h": 48, "fps": 10, "crf": 20, "seconds": 3, "sounds": [
                {"path": clip, "start": 0.5, "length": 1.0, "at": 1.0, "speed": 0.4, "fade_in": 0.2, "fade_out": 0.3},
                {"path": clip, "start": 0, "length": 1.0, "at": 0, "speed": 2, "volume": 0.5}]}))
            .unwrap()["id"].as_str().unwrap().to_owned();
            for i in 0..30u8 {
                frame(&id, &mut &vec![i * 8; 64 * 48 * 4][..]).unwrap();
            }
            finish(&id, true).unwrap();
            let p = probe(&to).unwrap();
            assert_eq!((p.w, p.h, p.sound), (64, 48, end == "mp4"));
            assert!((p.seconds - 3.0).abs() < 0.15, "{end} lasts {}", p.seconds);
        }
        let loud = peaks(&f.join("out.mp4")).unwrap();
        assert!(loud[10] > 5 && loud[80] > 5 && loud[40] < 3, "sounds are where they belong: {loud:?}");
        assert!(strip(&clip, 5, 2.0).unwrap().starts_with(&[0xFF, 0xD8]));
        assert!(!still(&clip, 1.0, 0).unwrap().is_empty());
        let id = start(&json!({"path": f.join("no.mp4"), "w": 64, "h": 48, "fps": 10, "crf": 20, "seconds": 3})).unwrap()["id"].as_str().unwrap().to_owned();
        finish(&id, false).unwrap();
        assert_eq!(fs::read_dir(&f).unwrap().count(), 3, "a film that was given up leaves nothing");
        fs::remove_dir_all(f).unwrap();
    }
}
