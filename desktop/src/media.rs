//! Pictures: small versions for the library, files the web engines cannot show, what is noted inside them, and saving.

use crate::{files, video};
use fast_image_resize as fir;
use image::{DynamicImage, ImageDecoder, ImageReader, Limits};
use img_parts::{Bytes, ImageEXIF};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Condvar, Mutex, PoisonError},
};

/// What the web engines of all systems show by themselves.
const SHOWN: &[&str] = &["jpg", "jpeg", "jfif", "png", "gif", "webp", "bmp", "svg", "ico"];
/// What becomes a normal picture first.
const CONVERTED: &[&str] = &["heic", "heif", "avif", "tif", "tiff", "psd", "tga", "jp2", "j2k", "ppm", "pgm", "pbm", "dds", "exr", "hdr", "qoi", "jxr"];
/// Raw files of cameras. They hold a finished JPEG next to the raw data, and that one is used.
const RAW: &[&str] = &["dng", "cr2", "cr3", "nef", "nrw", "arw", "sr2", "raf", "orf", "rw2", "pef", "srw", "raw", "rwl", "3fr", "erf", "kdc"];
const VIDEO: &[&str] = &["mp4", "m4v", "mov", "mkv", "webm", "avi", "wmv", "flv", "3gp", "3g2", "mpg", "mpeg", "mts", "m2ts", "ogv", "vob", "asf", "f4v"];
const SOUND: &[&str] = &["mp3", "m4a", "aac", "wav", "flac", "ogg", "opus", "wma", "aiff", "aif"];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    Picture,
    Raw,
    Video,
    Sound,
}

pub fn ending(path: &Path) -> String {
    path.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default()
}

pub fn kind(path: &Path) -> Option<Kind> {
    let e = ending(path);
    let e = e.as_str();
    if SHOWN.contains(&e) || CONVERTED.contains(&e) {
        Some(Kind::Picture)
    } else if RAW.contains(&e) {
        Some(Kind::Raw)
    } else if VIDEO.contains(&e) {
        Some(Kind::Video)
    } else if SOUND.contains(&e) {
        Some(Kind::Sound)
    } else {
        None
    }
}

/// Lets only a few large jobs run at a time, so that the computer stays quick and memory small.
struct Gate(Mutex<usize>, Condvar);
static GATE: Gate = Gate(Mutex::new(0), Condvar::new());

struct Pass;

impl Gate {
    fn enter(&self) -> Pass {
        let most = std::thread::available_parallelism().map_or(2, |n| (n.get() / 2).clamp(2, 6));
        let mut inside = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        while *inside >= most {
            inside = self.1.wait(inside).unwrap_or_else(PoisonError::into_inner);
        }
        *inside += 1;
        Pass
    }
}

impl Drop for Pass {
    fn drop(&mut self) {
        *GATE.0.lock().unwrap_or_else(PoisonError::into_inner) -= 1;
        GATE.1.notify_one();
    }
}

struct Picture {
    image: DynamicImage,
    icc: Option<Vec<u8>>,
}

fn decode_bytes(data: &[u8]) -> Result<Picture, String> {
    let mut reader = ImageReader::new(std::io::Cursor::new(data)).with_guessed_format().map_err(|e| e.to_string())?;
    let mut limits = Limits::default();
    limits.max_alloc = Some(2 << 30);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().map_err(|e| e.to_string())?;
    let turn = decoder.orientation().map_err(|e| e.to_string())?;
    let icc = decoder.icc_profile().ok().flatten();
    let mut image = DynamicImage::from_decoder(decoder).map_err(|e| e.to_string())?;
    image.apply_orientation(turn);
    Ok(Picture { image, icc })
}

/// The largest JPEG inside a raw file, and which way up it goes.
fn raw_preview(path: &Path) -> Result<Vec<u8>, String> {
    let data = fs::read(path).map_err(|e| e.to_string())?;
    let mut best: &[u8] = &[];
    let mut at = 0;
    while let Some(found) = data[at..].windows(3).position(|w| w == [0xFF, 0xD8, 0xFF]) {
        let start = at + found;
        match jpeg_end(&data[start..]) {
            Some(length) => {
                if length > best.len() {
                    best = &data[start..start + length];
                }
                at = start + length;
            }
            None => at = start + 3,
        }
    }
    if best.len() < 1024 {
        return Err("no picture inside this raw file".into());
    }
    // The preview seldom says how the camera was held, but the raw file does.
    let own = exif::Reader::new().read_from_container(&mut std::io::Cursor::new(best)).ok().and_then(|e| e.get_field(exif::Tag::Orientation, exif::In::PRIMARY).cloned());
    let turn = read_exif(path).and_then(|e| e.get_field(exif::Tag::Orientation, exif::In::PRIMARY)?.value.get_uint(0)).unwrap_or(1);
    if own.is_none() && (2..=8).contains(&turn) && let Ok(mut jpeg) = img_parts::jpeg::Jpeg::from_bytes(Bytes::copy_from_slice(best)) {
        let tiff = [b"II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0".as_slice(), &[turn as u8, 0, 0, 0, 0, 0, 0, 0]].concat();
        jpeg.set_exif(Some(tiff.into()));
        return Ok(jpeg.encoder().bytes().to_vec());
    }
    Ok(best.to_vec())
}

/// Follows the parts of a JPEG to its end. Raw data has no such order, so chance hits fall out here.
fn jpeg_end(data: &[u8]) -> Option<usize> {
    let mut at = 2;
    loop {
        if *data.get(at)? != 0xFF {
            return None;
        }
        let marker = *data.get(at + 1)?;
        match marker {
            0xFF => at += 1,
            0xD9 => return Some(at + 2),
            0x01 | 0xD0..=0xD7 => at += 2,
            0xC3 => return None, // Lossless: this is the raw picture itself.
            0xC0..=0xFE => {
                let length = usize::from(*data.get(at + 2)?) << 8 | usize::from(*data.get(at + 3)?);
                if length < 2 {
                    return None;
                }
                at += 2 + length;
                if marker == 0xDA {
                    loop {
                        at += data.get(at..)?.iter().position(|b| *b == 0xFF)?;
                        match *data.get(at + 1)? {
                            0 | 0xD0..=0xD7 => at += 2,
                            0xFF => at += 1,
                            _ => break,
                        }
                    }
                }
            }
            _ => return None,
        }
    }
}

fn decode(path: &Path) -> Result<Picture, String> {
    let e = ending(path);
    if RAW.contains(&e.as_str()) {
        return decode_bytes(&raw_preview(path)?);
    }
    let own = fs::read(path).map_err(|e| e.to_string()).and_then(|d| decode_bytes(&d));
    own.or_else(|_| Ok(Picture { image: image::load_from_memory(&video::still(path, 0.0, 0)?).map_err(|e| e.to_string())?, icc: None }))
}

fn shrink(image: &DynamicImage, side: u32) -> Result<DynamicImage, String> {
    let (w, h) = (image.width().max(1), image.height().max(1));
    let scale = (f64::from(side) / f64::from(w.min(h))).min(f64::from(side * 3) / f64::from(w.max(h))).min(1.0);
    let (nw, nh) = (((f64::from(w) * scale).round() as u32).max(1), ((f64::from(h) * scale).round() as u32).max(1));
    let source = if image.color().has_alpha() { DynamicImage::ImageRgba8(image.to_rgba8()) } else { DynamicImage::ImageRgb8(image.to_rgb8()) };
    let mut out = DynamicImage::new(nw, nh, source.color());
    fir::Resizer::new().resize(&source, &mut out, &fir::ResizeOptions::new().resize_alg(fir::ResizeAlg::Convolution(fir::FilterType::Hamming))).map_err(|e| e.to_string())?;
    Ok(out)
}

/// Puts a picture with see-through parts on a light ground, because JPEG knows none.
fn flat(image: &DynamicImage) -> image::RgbImage {
    if !image.color().has_alpha() {
        return image.to_rgb8();
    }
    let rgba = image.to_rgba8();
    image::RgbImage::from_fn(rgba.width(), rgba.height(), |x, y| {
        let p = rgba.get_pixel(x, y).0;
        let (a, ground) = (u32::from(p[3]), if (x / 12 + y / 12) % 2 == 0 { 255 } else { 226 });
        image::Rgb([0, 1, 2].map(|i| ((u32::from(p[i]) * a + ground * (255 - a)) / 255) as u8))
    })
}

fn jpeg(rgb: &image::RgbImage, quality: u8, icc: Option<&[u8]>) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    let mut encoder = jpeg_encoder::Encoder::new(&mut out, quality);
    if quality >= 90 {
        encoder.set_sampling_factor(jpeg_encoder::SamplingFactor::R_4_4_4);
    }
    encoder.set_optimized_huffman_tables(quality >= 70);
    if let Some(icc) = icc {
        let _ = encoder.add_icc_profile(icc);
    }
    let size = |n: u32| u16::try_from(n).map_err(|_| "JPEG allows at most 65,535 pixels on a side".to_owned());
    encoder.encode(rgb.as_raw(), size(rgb.width())?, size(rgb.height())?, jpeg_encoder::ColorType::Rgb).map_err(|e| e.to_string())?;
    Ok(out)
}

/// A name for what is kept about a file, which changes when the file does.
fn mark(path: &Path, extra: &str) -> String {
    let about = path.metadata().ok();
    let time = about.as_ref().map(files::modified).unwrap_or_default();
    files::hash(format!("{}|{}|{time}|{extra}", path.display(), about.map_or(0, |a| a.len())).as_bytes())
}

pub fn kept(folder: &str, path: &Path, extra: &str, end: &str) -> PathBuf {
    let name = mark(path, extra);
    files::cache().join(folder).join(&name[..2]).join(format!("{name}.{end}"))
}

pub fn thumb(path: &Path, side: u32) -> Result<Vec<u8>, String> {
    let side = if side > 360 { 640 } else { 320 };
    let file = kept("thumbs", path, &side.to_string(), "jpg");
    if let Ok(data) = fs::read(&file) {
        return Ok(data);
    }
    let pass = GATE.enter();
    let picture = match kind(path) {
        Some(Kind::Video) => Picture { image: image::load_from_memory(&video::cover(path, side)?).map_err(|e| e.to_string())?, icc: None },
        Some(Kind::Sound) | None => return Err("not a picture".into()),
        _ if ending(path) == "svg" => return Err("shown as it is".into()),
        _ => decode(path)?,
    };
    let data = jpeg(&flat(&shrink(&picture.image, side)?), 82, picture.icc.as_deref())?;
    drop(pass);
    let _ = files::write(&file, &data);
    Ok(data)
}

/// A file that every web engine shows in full size.
pub fn view(path: &Path) -> Result<String, String> {
    let e = ending(path);
    if SHOWN.contains(&e.as_str()) {
        return Ok(path.to_string_lossy().into_owned());
    }
    let clear = matches!(e.as_str(), "psd" | "tga" | "tif" | "tiff" | "avif" | "dds" | "qoi");
    let file = kept("views", path, "", if clear { "png" } else { "jpg" });
    if !file.is_file() {
        let _pass = GATE.enter();
        let data = if RAW.contains(&e.as_str()) {
            raw_preview(path)?
        } else {
            let picture = decode(path)?;
            if clear { png(&picture.image.to_rgba8(), picture.icc)? } else { jpeg(&flat(&picture.image), 95, picture.icc.as_deref())? }
        };
        files::write(&file, &data).map_err(|e| e.to_string())?;
    }
    Ok(file.to_string_lossy().into_owned())
}

fn png(image: &image::RgbaImage, icc: Option<Vec<u8>>) -> Result<Vec<u8>, String> {
    use image::{ExtendedColorType, ImageEncoder, codecs::png};
    let mut out = Vec::new();
    let mut encoder = png::PngEncoder::new_with_quality(&mut out, png::CompressionType::Fast, png::FilterType::Adaptive);
    if let Some(icc) = icc {
        let _ = encoder.set_icc_profile(icc);
    }
    // Without see-through parts the file is a quarter smaller.
    if image.pixels().all(|p| p.0[3] == 255) {
        let rgb: Vec<u8> = image.pixels().flat_map(|p| [p.0[0], p.0[1], p.0[2]]).collect();
        encoder.write_image(&rgb, image.width(), image.height(), ExtendedColorType::Rgb8).map_err(|e| e.to_string())?;
    } else {
        encoder.write_image(image, image.width(), image.height(), ExtendedColorType::Rgba8).map_err(|e| e.to_string())?;
    }
    Ok(out)
}

// ---- What is noted inside a file ----

pub fn read_exif(path: &Path) -> Option<exif::Exif> {
    let file = fs::File::open(path).ok()?;
    exif::Reader::new().continue_on_error(true).read_from_container(&mut std::io::BufReader::new(file)).or_else(|e| e.distill_partial_result(|_| {})).ok()
}

/// What the library knows about a file without opening it again.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Notes {
    pub w: u32,
    pub h: u32,
    /// Milliseconds since 1970 as the camera's clock showed them, without a time zone. 0 when nothing says so.
    pub taken: i64,
    pub camera: String,
    pub place: Option<(f32, f32)>,
    pub seconds: f32,
}

fn text(e: &exif::Exif, tag: exif::Tag) -> String {
    match e.get_field(tag, exif::In::PRIMARY).map(|f| &f.value) {
        Some(exif::Value::Ascii(parts)) => parts.iter().map(|p| String::from_utf8_lossy(p)).collect::<Vec<_>>().join(" ").trim_matches(|c: char| c == '\0' || c.is_whitespace()).to_owned(),
        _ => String::new(),
    }
}

/// Days since 1970 of a date (Howard Hinnant's rule).
pub fn days(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let of_era = y.rem_euclid(400);
    let of_year = (153 * ((m + 9) % 12) + 2) / 5 + d - 1;
    era * 146_097 + of_era * 365 + of_era / 4 - of_era / 100 + of_year - 719_468
}

/// Reads "2026:12:28 18:04:09" and "2026-12-28T18:04:09.000000Z".
pub fn moment(text: &str) -> Option<i64> {
    let numbers: Vec<i64> = text.split(|c: char| !c.is_ascii_digit()).filter(|p| !p.is_empty()).take(6).filter_map(|p| p.parse().ok()).collect();
    let [y, m, d, h, min, s] = numbers[..] else { return None };
    ((1800..3000).contains(&y) && (1..=12).contains(&m) && (1..=31).contains(&d) && h < 24 && min < 60 && s < 61).then(|| (days(y, m, d) * 86_400 + h * 3600 + min * 60 + s) * 1000)
}

fn place(e: &exif::Exif) -> Option<(f32, f32)> {
    let read = |tag, side, minus: &str| {
        let exif::Value::Rational(v) = &e.get_field(tag, exif::In::PRIMARY)?.value else { return None };
        let [d, m, s] = v.get(..3)?.iter().map(|r| r.to_f64()).collect::<Vec<_>>()[..] else { return None };
        let degrees = d + m / 60.0 + s / 3600.0;
        degrees.is_finite().then(|| if text(e, side).starts_with(minus) { -degrees } else { degrees } as f32)
    };
    let at = (read(exif::Tag::GPSLatitude, exif::Tag::GPSLatitudeRef, "S")?, read(exif::Tag::GPSLongitude, exif::Tag::GPSLongitudeRef, "W")?);
    (at != (0.0, 0.0) && at.0.abs() <= 90.0 && at.1.abs() <= 180.0).then_some(at)
}

pub fn notes(path: &Path) -> Notes {
    if kind(path) == Some(Kind::Video) {
        return video::probe(path).map(|p| Notes { w: p.w, h: p.h, taken: p.taken, seconds: p.seconds as f32, place: p.place, ..Notes::default() }).unwrap_or_default();
    }
    let mut n = Notes::default();
    if let Ok(size) = image::image_dimensions(path) {
        (n.w, n.h) = size;
    }
    let Some(e) = read_exif(path) else { return n };
    let number = |tag| e.get_field(tag, exif::In::PRIMARY).and_then(|f| f.value.get_uint(0)).unwrap_or(0);
    if n.w == 0 || kind(path) == Some(Kind::Raw) {
        let (w, h) = (number(exif::Tag::PixelXDimension), number(exif::Tag::PixelYDimension));
        if w > 0 && h > 0 {
            (n.w, n.h) = (w, h);
        }
    }
    if (5..=8).contains(&number(exif::Tag::Orientation)) {
        (n.w, n.h) = (n.h, n.w);
    }
    n.taken = [exif::Tag::DateTimeOriginal, exif::Tag::DateTimeDigitized, exif::Tag::DateTime].into_iter().find_map(|t| moment(&text(&e, t))).unwrap_or(0);
    let (make, model) = (text(&e, exif::Tag::Make), text(&e, exif::Tag::Model));
    let first = make.split(' ').next().unwrap_or_default().to_lowercase();
    n.camera = if model.to_lowercase().starts_with(&first) || make.is_empty() { model } else { format!("{make} {model}") }.trim().chars().take(80).collect();
    n.place = place(&e);
    n
}

/// Everything about one file, for the information pane.
pub fn details(path: &Path) -> Result<Value, String> {
    let about = path.metadata().map_err(|e| e.to_string())?;
    let n = notes(path);
    let mut all = json!({"path": path, "size": about.len(), "modified": files::modified(&about), "notes": n});
    if kind(path) == Some(Kind::Video) {
        all["video"] = json!(video::probe(path).ok());
    } else if let Some(e) = read_exif(path) {
        let show = |t| e.get_field(t, exif::In::PRIMARY).map(|f| f.display_value().with_unit(&e).to_string()).unwrap_or_default();
        all["exif"] = json!({
            "lens": text(&e, exif::Tag::LensModel), "aperture": show(exif::Tag::FNumber), "time": show(exif::Tag::ExposureTime),
            "iso": show(exif::Tag::PhotographicSensitivity), "focal": show(exif::Tag::FocalLength), "flash": show(exif::Tag::Flash),
            "software": text(&e, exif::Tag::Software), "artist": text(&e, exif::Tag::Artist), "copyright": text(&e, exif::Tag::Copyright),
        });
    }
    Ok(all)
}

/// The EXIF block of a file as it is, for a picture made from it: upright, without the old small preview, which would
/// still show what was cropped away, and without the place if that is wanted.
fn carried(source: &Path, keep_place: bool) -> Option<Vec<u8>> {
    let e = read_exif(source)?;
    let mut data = e.buf().to_vec();
    let little = data.starts_with(b"II");
    let u16_at = |d: &[u8], at: usize| d.get(at..at + 2).map(|b| if little { u16::from_le_bytes([b[0], b[1]]) } else { u16::from_be_bytes([b[0], b[1]]) });
    let u32_at = |d: &[u8], at: usize| d.get(at..at + 4).map(|b| if little { u32::from_le_bytes([b[0], b[1], b[2], b[3]]) } else { u32::from_be_bytes([b[0], b[1], b[2], b[3]]) });
    let first = u32_at(&data, 4)? as usize;
    let count = usize::from(u16_at(&data, first)?);
    // The second list describes the small preview.
    let next = first + 2 + count * 12;
    if let Some(second) = u32_at(&data, next).filter(|s| *s > 0) {
        let second = second as usize;
        let n = usize::from(u16_at(&data, second).unwrap_or(0));
        let value = |tag| (0..n).map(|i| second + 2 + i * 12).find(|at| u16_at(&data, *at) == Some(tag)).and_then(|at| u32_at(&data, at + 8)).map(|v| v as usize);
        if let (Some(at), Some(length)) = (value(0x0201), value(0x0202)) && let Some(end) = at.checked_add(length) && end <= data.len() {
            data[at..end].fill(0);
        }
        data[next..next + 4].fill(0);
    }
    for i in 0..count {
        let at = first + 2 + i * 12;
        match u16_at(&data, at)? {
            0x0112 => {
                let one = if little { [1, 0, 0, 0] } else { [0, 1, 0, 0] };
                data.get_mut(at + 8..at + 12)?.copy_from_slice(&one);
            }
            0x8825 if !keep_place => {
                let list = u32_at(&data, at + 8)? as usize;
                for f in (0..usize::from(u16_at(&data, list)?)).map(|i| list + 2 + i * 12) {
                    let (kind, n) = (u16_at(&data, f + 2)?, u32_at(&data, f + 4)? as usize);
                    let size = n.checked_mul(match kind { 1 | 2 | 6 | 7 => 1, 3 | 8 => 2, 5 | 10 | 12 => 8, _ => 4 })?;
                    if size > 4 {
                        let from = u32_at(&data, f + 8)? as usize;
                        data.get_mut(from..from.checked_add(size)?)?.fill(0);
                    }
                    data.get_mut(f..f + 12)?.fill(0);
                }
                // An empty list, so that nobody takes the zeros for a place.
                data.get_mut(list..list + 2)?.fill(0);
            }
            // Notes of the maker may hold anything, such as another preview.
            _ => {}
        }
    }
    Some(data)
}

// ---- Saving ----

#[derive(Deserialize, Default)]
#[serde(default)]
struct Save {
    path: String,
    w: u32,
    h: u32,
    quality: f32,
    /// The picture this one was made from.
    source: String,
    keep_info: bool,
    keep_place: bool,
    /// Writes over a file that is there. The first original stays with the app, to go back to.
    replace: bool,
    /// How to make it again from the original.
    recipe: Value,
}

pub fn encode(image: &image::RgbaImage, end: &str, quality: f32) -> Result<Vec<u8>, String> {
    let quality = if quality > 0.0 { quality.clamp(1.0, 100.0) } else { 92.0 };
    let (w, h) = image.dimensions();
    let on_white = || {
        let rgb = image.pixels().flat_map(|p| {
            let a = u32::from(p.0[3]);
            [0, 1, 2].map(|i| ((u32::from(p.0[i]) * a + 255 * (255 - a) + 127) / 255) as u8)
        });
        image::RgbImage::from_raw(w, h, rgb.collect()).expect("three bytes for each pixel")
    };
    match end {
        "jpg" | "jpeg" | "jfif" => jpeg(&on_white(), quality as u8, None),
        "png" => png(image, None),
        "webp" => {
            if w.max(h) > 16383 {
                return Err("WebP allows at most 16,383 pixels on a side".into());
            }
            let encoder = webp::Encoder::from_rgba(image, w, h);
            Ok(if quality >= 100.0 { encoder.encode_lossless() } else { encoder.encode(quality) }.to_vec())
        }
        "pdf" => Ok(pdf(&jpeg(&on_white(), quality as u8, None)?, w, h)),
        "tif" | "tiff" | "bmp" | "ico" => {
            let format = match end {
                "bmp" => image::ImageFormat::Bmp,
                "ico" => image::ImageFormat::Ico,
                _ => image::ImageFormat::Tiff,
            };
            let mut out = std::io::Cursor::new(Vec::new());
            if format == image::ImageFormat::Ico {
                let side = 256.min(w).min(h);
                DynamicImage::ImageRgba8(image.clone()).resize(side, side, image::imageops::FilterType::Lanczos3).write_to(&mut out, format)
            } else {
                image.write_to(&mut out, format)
            }
            .map_err(|e| e.to_string())?;
            Ok(out.into_inner())
        }
        _ => Err(format!("cannot write .{end} files")),
    }
}

/// One page that holds one JPEG, as large as an A4 sheet allows.
fn pdf(jpeg: &[u8], w: u32, h: u32) -> Vec<u8> {
    let (pw, ph) = if w > h { (842.0, 595.0) } else { (595.0, 842.0) };
    let scale = (pw / f64::from(w)).min(ph / f64::from(h));
    let (iw, ih) = (f64::from(w) * scale, f64::from(h) * scale);
    let draw = format!("q {iw:.2} 0 0 {ih:.2} {:.2} {:.2} cm /I Do Q", (pw - iw) / 2.0, (ph - ih) / 2.0);
    let parts: [Vec<u8>; 5] = [
        b"<</Type/Catalog/Pages 2 0 R>>".to_vec(),
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>".to_vec(),
        format!("<</Type/Page/Parent 2 0 R/MediaBox[0 0 {pw} {ph}]/Contents 4 0 R/Resources<</XObject<</I 5 0 R>>>>>>").into_bytes(),
        format!("<</Length {}>>stream\n{draw}\nendstream", draw.len()).into_bytes(),
        [format!("<</Type/XObject/Subtype/Image/Width {w}/Height {h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length {}>>stream\n", jpeg.len()).as_bytes(), jpeg, b"\nendstream"].concat(),
    ];
    let mut out = b"%PDF-1.4\n".to_vec();
    let mut places = Vec::new();
    for (i, part) in parts.iter().enumerate() {
        places.push(out.len());
        out.extend(format!("{} 0 obj", i + 1).bytes());
        out.extend(part);
        out.extend(b"endobj\n");
    }
    let table = out.len();
    out.extend(format!("xref\n0 6\n0000000000 65535 f \n{}trailer<</Size 6/Root 1 0 R>>\nstartxref\n{table}\n%%EOF", places.iter().map(|p| format!("{p:010} 00000 n \n")).collect::<String>()).bytes());
    out
}

fn with_exif(data: Vec<u8>, end: &str, info: Vec<u8>) -> Vec<u8> {
    let bytes = Bytes::from(data.clone());
    let done = match end {
        "jpg" | "jpeg" | "jfif" => img_parts::jpeg::Jpeg::from_bytes(bytes).ok().map(|mut p| {
            p.set_exif(Some(info.into()));
            p.encoder().bytes()
        }),
        "png" => img_parts::png::Png::from_bytes(bytes).ok().map(|mut p| {
            p.set_exif(Some(info.into()));
            p.encoder().bytes()
        }),
        "webp" => webp_with(&data, &info).map(Bytes::from),
        _ => None,
    };
    done.map_or(data, |d| d.to_vec())
}

/// Readers only look for a block when the head of the file announces it, and small WebP files have no such head.
fn webp_with(data: &[u8], info: &[u8]) -> Option<Vec<u8>> {
    let (w, h) = image::ImageReader::new(std::io::Cursor::new(data)).with_guessed_format().ok()?.into_dimensions().ok()?;
    let (mut rest, mut parts, mut flags) = (data.get(12..)?, Vec::<u8>::new(), 0x08);
    while rest.len() >= 8 {
        let size = u32::from_le_bytes(rest[4..8].try_into().ok()?) as usize;
        let whole = (8 + size + size % 2).min(rest.len());
        match &rest[..4] {
            b"VP8X" => flags |= rest.get(8)?,
            b"EXIF" => {}
            kind => {
                // The fifth byte of a lossless picture says whether it has see-through parts.
                if kind == b"VP8L" && rest.get(12)? & 0x10 != 0 {
                    flags |= 0x10;
                }
                parts.extend(&rest[..whole]);
            }
        }
        rest = &rest[whole..];
    }
    let mut body = b"WEBPVP8X\x0a\0\0\0".to_vec();
    body.extend([flags, 0, 0, 0]);
    body.extend(&(w - 1).to_le_bytes()[..3]);
    body.extend(&(h - 1).to_le_bytes()[..3]);
    body.extend(parts);
    body.extend(b"EXIF");
    body.extend((info.len() as u32).to_le_bytes());
    body.extend(info);
    body.extend(vec![0; info.len() % 2]);
    Some([b"RIFF".as_slice(), &(body.len() as u32).to_le_bytes(), &body].concat())
}

pub fn save(question: &str, pixels: Vec<u8>) -> Result<Value, String> {
    let s: Save = serde_json::from_str(question).map_err(|e| e.to_string())?;
    let image = image::RgbaImage::from_raw(s.w, s.h, pixels).ok_or("the picture came incomplete")?;
    let mut path = PathBuf::from(&s.path);
    let end = ending(&path);
    let mut data = encode(&image, &end, s.quality)?;
    drop(image);
    let source = Path::new(&s.source);
    if s.keep_info && !s.source.is_empty() && let Some(info) = carried(files::original(source).as_deref().unwrap_or(source), s.keep_place) {
        data = with_exif(data, &end, info);
    }
    if path.exists() && !s.replace {
        path = files::free(&path);
    }
    if path.exists() {
        files::keep_original(&path)?;
    }
    files::write(&path, &data).map_err(|e| e.to_string())?;
    if s.replace && !s.recipe.is_null() {
        files::keep_recipe(&path, &s.recipe);
    }
    Ok(json!({"path": path, "size": data.len()}))
}

/// Turns a JPEG by a note inside it, without packing the picture again. Others are packed again without loss.
pub fn turn(path: &Path, right: bool) -> Result<(), String> {
    let data = fs::read(path).map_err(|e| e.to_string())?;
    let end = ending(path);
    let done = if matches!(end.as_str(), "jpg" | "jpeg" | "jfif") {
        let mut jpeg = img_parts::jpeg::Jpeg::from_bytes(Bytes::from(data)).map_err(|e| e.to_string())?;
        let mut info = jpeg.exif().map(|e| e.to_vec()).unwrap_or_default();
        if !set_turn(&mut info, right) {
            // Nothing says which way is up yet, or it is noted in a way this app leaves alone.
            if !info.is_empty() && read_exif(path).is_some_and(|e| e.get_field(exif::Tag::Orientation, exif::In::PRIMARY).is_none()) {
                return turn_pixels(path, right);
            }
            info = [b"II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0".as_slice(), &[if right { 6 } else { 8 }, 0, 0, 0, 0, 0, 0, 0]].concat();
        }
        jpeg.set_exif(Some(info.into()));
        jpeg.encoder().bytes().to_vec()
    } else {
        return turn_pixels(path, right);
    };
    files::write(path, &done).map_err(|e| e.to_string())
}

fn turn_pixels(path: &Path, right: bool) -> Result<(), String> {
    let end = ending(path);
    if !matches!(end.as_str(), "png" | "bmp" | "tif" | "tiff" | "webp" | "jpg" | "jpeg" | "jfif") {
        return Err("this kind of file cannot be turned in place".into());
    }
    let picture = decode(path)?;
    let turned = if right { picture.image.rotate90() } else { picture.image.rotate270() }.to_rgba8();
    let mut data = if end == "png" { png(&turned, picture.icc)? } else { encode(&turned, &end, 97.0)? };
    if let Some(info) = carried(path, true) {
        data = with_exif(data, &end, info);
    }
    files::keep_original(path)?;
    files::write(path, &data).map_err(|e| e.to_string())
}

/// Finds the note in the EXIF block and changes it by a quarter turn.
fn set_turn(info: &mut [u8], right: bool) -> bool {
    let little = info.starts_with(b"II");
    let n16 = |d: &[u8], at: usize| d.get(at..at + 2).map(|b| if little { u16::from_le_bytes([b[0], b[1]]) } else { u16::from_be_bytes([b[0], b[1]]) });
    let Some(first) = info.get(4..8).map(|b| if little { u32::from_le_bytes([b[0], b[1], b[2], b[3]]) } else { u32::from_be_bytes([b[0], b[1], b[2], b[3]]) } as usize) else { return false };
    let Some(count) = n16(info, first) else { return false };
    for at in (0..usize::from(count)).map(|i| first + 2 + i * 12) {
        if n16(info, at) == Some(0x0112) {
            let Some(old) = n16(info, at + 8) else { return false };
            let right_of = [1, 6, 7, 8, 5, 2, 3, 4, 1];
            let old = if (1..=8).contains(&old) { old } else { 1 };
            let new: u16 = if right { right_of[usize::from(old)] } else { (1..=8).find(|n| right_of[usize::from(*n)] == old).unwrap_or(1) };
            info[at + 8..at + 10].copy_from_slice(&if little { new.to_le_bytes() } else { new.to_be_bytes() });
            return true;
        }
    }
    false
}

pub fn copy_picture(w: usize, h: usize, pixels: Vec<u8>) -> Result<Value, String> {
    if pixels.len() != w * h * 4 {
        return Err("the picture came incomplete".into());
    }
    // On Linux the picture is only there as long as somebody holds it.
    static BOARD: Mutex<Option<arboard::Clipboard>> = Mutex::new(None);
    let mut board = BOARD.lock().unwrap_or_else(PoisonError::into_inner);
    if board.is_none() {
        *board = Some(arboard::Clipboard::new().map_err(|e| e.to_string())?);
    }
    board.as_mut().expect("it was just made").set_image(arboard::ImageData { width: w, height: h, bytes: pixels.into() }).map_err(|e| e.to_string())?;
    Ok(Value::Null)
}

/// The picture on the clipboard as a new file.
pub fn paste_picture(folder: &Path) -> Result<PathBuf, String> {
    let board = arboard::Clipboard::new().and_then(|mut b| b.get_image()).map_err(|e| e.to_string())?;
    let image = image::RgbaImage::from_raw(board.width as u32, board.height as u32, board.bytes.into_owned()).ok_or("the picture came incomplete")?;
    let path = files::free(&folder.join("Clipboard.png"));
    files::write(&path, &png(&image, None)?).map_err(|e| e.to_string())?;
    Ok(path)
}

/// A few numbers that are close for pictures that look alike: brighter or darker than the neighbour on a 9 × 8 grid.
pub fn likeness(path: &Path) -> Result<u64, String> {
    let small = image::load_from_memory(&thumb(path, 320)?).map_err(|e| e.to_string())?.resize_exact(9, 8, image::imageops::FilterType::Triangle).to_luma8();
    Ok((0..64).fold(0, |bits, i| bits << 1 | u64::from(small.get_pixel(i % 8, i / 8).0[0] > small.get_pixel(i % 8 + 1, i / 8).0[0])))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder() -> PathBuf {
        let f = std::env::temp_dir().join(format!("ingun-media-{}-{:?}", std::process::id(), std::thread::current().id()));
        fs::create_dir_all(&f).unwrap();
        f
    }

    fn colours(w: u32, h: u32) -> image::RgbaImage {
        image::RgbaImage::from_fn(w, h, |x, y| image::Rgba([(x * 255 / w) as u8, (y * 255 / h) as u8, 90, 255]))
    }

    /// A block with orientation 6, a camera, a place, and a small preview.
    fn block() -> Vec<u8> {
        let mut d = b"II*\0\x08\0\0\0".to_vec();
        let entry = |d: &mut Vec<u8>, tag: u16, kind: u16, n: u32, value: u32| {
            d.extend(tag.to_le_bytes());
            d.extend(kind.to_le_bytes());
            d.extend(n.to_le_bytes());
            d.extend(value.to_le_bytes());
        };
        d.extend(3u16.to_le_bytes());
        entry(&mut d, 0x010F, 2, 4, u32::from_le_bytes(*b"Cam\0"));
        entry(&mut d, 0x0112, 3, 1, 6);
        entry(&mut d, 0x8825, 4, 1, 80);
        d.extend(170u32.to_le_bytes()); // The list of the preview.
        d.resize(80, 0);
        d.extend(4u16.to_le_bytes());
        entry(&mut d, 1, 2, 2, u32::from(b'N'));
        entry(&mut d, 2, 5, 3, 134);
        entry(&mut d, 3, 2, 2, u32::from(b'E'));
        entry(&mut d, 4, 5, 3, 134);
        d.extend([0; 4]);
        for n in [13u32, 1, 45, 1, 0, 1] {
            d.extend(n.to_le_bytes());
        }
        d.resize(170, 0);
        d.extend(2u16.to_le_bytes());
        entry(&mut d, 0x0201, 4, 1, 204);
        entry(&mut d, 0x0202, 4, 1, 6);
        d.extend([0; 4]);
        d.resize(204, 0);
        d.extend(b"SECRET");
        d
    }

    #[test]
    fn info_goes_along_without_what_should_stay_private() {
        let f = folder();
        let a = f.join("a.jpg");
        fs::write(&a, with_exif(encode(&colours(60, 40), "jpg", 90.0).unwrap(), "jpg", block())).unwrap();
        let n = notes(&a);
        assert_eq!((n.w, n.h), (40, 60), "it is shown upright");
        assert_eq!(n.place, Some((13.75, 13.75)));
        for (name, keep_place) in [("b.jpg", true), ("c.jpg", false), ("d.png", false), ("e.webp", true)] {
            let q = json!({"path": f.join(name), "w": 40, "h": 60, "quality": 90, "source": a, "keep_info": true, "keep_place": keep_place});
            save(&q.to_string(), colours(40, 60).into_raw()).unwrap();
            let n = notes(&f.join(name));
            assert_eq!((n.w, n.h, n.camera.as_str(), n.place.is_some()), (40, 60, "Cam", keep_place), "{name}");
            assert!(!fs::read(f.join(name)).unwrap().windows(6).any(|w| w == b"SECRET"), "{name}");
        }
        fs::remove_dir_all(f).unwrap();
    }

    #[test]
    fn four_turns_are_none() {
        let f = folder();
        for name in ["a.jpg", "a.png"] {
            let a = f.join(name);
            fs::write(&a, encode(&colours(60, 40), &ending(&a), 95.0).unwrap()).unwrap();
            turn(&a, true).unwrap();
            let once = decode(&a).unwrap().image.to_rgb8();
            assert_eq!(once.dimensions(), (40, 60));
            assert!(once.get_pixel(38, 2).0[0] < 40 && once.get_pixel(2, 2).0[1] > 200, "{name}: the lower left corner is now at the upper left");
            for _ in 0..3 {
                turn(&a, true).unwrap();
            }
            turn(&a, false).unwrap();
            turn(&a, true).unwrap();
            assert_eq!(decode(&a).unwrap().image.to_rgb8().dimensions(), (60, 40));
        }
        fs::remove_dir_all(f).unwrap();
    }

    #[test]
    fn every_format_can_be_read_again() {
        for end in ["jpg", "png", "webp", "tiff", "bmp", "ico"] {
            let data = encode(&colours(300, 280), end, 90.0).unwrap();
            let back = decode_bytes(&data).unwrap().image.to_rgb8();
            assert!(back.width() >= 256, "{end}");
            assert!((i32::from(back.get_pixel(back.width() - 1, 0).0[0]) - 254).abs() < 14, "{end}");
        }
        let page = encode(&colours(30, 20), "pdf", 90.0).unwrap();
        assert!(page.starts_with(b"%PDF") && page.ends_with(b"%%EOF"));
        assert!(encode(&colours(3, 2), "exe", 90.0).is_err());
    }

    #[test]
    fn the_picture_in_a_raw_file_is_found() {
        let f = folder();
        let large = encode(&colours(300, 200), "jpg", 90.0).unwrap();
        let small = encode(&colours(30, 20), "jpg", 90.0).unwrap();
        let raw = f.join("a.nef");
        fs::write(&raw, [b"xxxx\xFF\xD8\xFF\x12".as_slice(), &small, &[0xFF, 0xD8, 0xFF, 0, 1, 2], &large, &[7; 5000]].concat()).unwrap();
        assert_eq!(raw_preview(&raw).unwrap(), large);
        fs::remove_dir_all(f).unwrap();
    }

    #[test]
    fn times_are_read() {
        assert_eq!(moment("1970:01:02 00:00:01"), Some(86_401_000));
        assert_eq!(moment("2026-12-28T11:20:27.000000Z"), Some(1_798_456_827_000));
        assert_eq!(moment("0000:00:00 00:00:00"), None);
        assert_eq!(moment("    :  :     :  :  "), None);
    }
}
