//! The page talks to the program through a small web server that only this computer can reach.
//!
//! Video needs real addresses with ranges, which the web engines do not offer to schemes of an app on every system.
//! Every address starts with a secret made at each start, and the name of the host is checked, so that neither another
//! user nor a website that points its name at 127.0.0.1 gets an answer.

use crate::{api, media, video};
use std::{
    collections::HashMap,
    fs::File,
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom, Write},
    net::{Ipv4Addr, TcpListener, TcpStream},
    path::Path,
    sync::{Mutex, OnceLock, PoisonError, mpsc},
    time::Duration,
};

const UI: &[(&str, &[u8])] = include!(concat!(env!("OUT_DIR"), "/ui.rs"));
const CSP: &str = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src http://127.0.0.1:*; font-src 'self'; connect-src 'self' http://127.0.0.1:*; base-uri 'none'; form-action 'none'";
/// A picture of 200 megapixels.
const LARGEST_BODY: usize = 900 << 20;

pub struct Request {
    pub path: String,
    pub query: HashMap<String, String>,
    range: Option<(u64, Option<u64>)>,
    length: usize,
}

impl Request {
    pub fn get(&self, key: &str) -> &str {
        self.query.get(key).map_or("", String::as_str)
    }

    pub fn number(&self, key: &str) -> f64 {
        self.get(key).parse().ok().filter(|n: &f64| n.is_finite()).unwrap_or(0.0)
    }
}

/// What goes back to the page.
pub enum Answer {
    Bytes(&'static str, Vec<u8>),
    /// A file, whole or in part.
    File(String),
    /// Something of unknown length. It ends when the function does.
    Stream(Box<dyn FnOnce(&mut dyn Write) -> io::Result<()> + Send>),
    Error(u16, String),
}

/// A web engine opens at most six connections to one address. A video that waits keeps its own, and so do thumbnails that
/// are still being made. So there are several addresses, and nothing has to wait for something of another kind.
#[derive(Clone, Copy, PartialEq)]
enum Door {
    /// The page itself, pictures and news.
    Page,
    /// Videos and sounds, also as single frames for the export.
    Media,
    /// What the person does.
    Calls,
}

const MEDIA: usize = 8;

fn listen(door: Door) -> u16 {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).expect("a port of this computer");
    let port = listener.local_addr().expect("a port").port();
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let _ = std::thread::Builder::new().stack_size(2 << 20).spawn(move || {
                let _ = serve(stream, port, door);
            });
        }
    });
    port
}

/// Where the page gets videos and sounds from.
pub fn doors() -> &'static [String] {
    static LIST: OnceLock<Vec<String>> = OnceLock::new();
    LIST.get_or_init(|| (0..MEDIA).map(|_| format!("http://127.0.0.1:{}/{}/", listen(Door::Media), address().1)).collect())
}

/// Where the page sends its calls to.
pub fn calls() -> &'static str {
    static ONE: OnceLock<String> = OnceLock::new();
    ONE.get_or_init(|| format!("http://127.0.0.1:{}/{}/", listen(Door::Calls), address().1))
}

pub fn address() -> &'static (u16, String) {
    static ADDRESS: OnceLock<(u16, String)> = OnceLock::new();
    ADDRESS.get_or_init(|| {
        let mut secret = [0; 16];
        getrandom::fill(&mut secret).expect("a random number");
        let token = format!("{:032x}", u128::from_ne_bytes(secret));
        (listen(Door::Page), token)
    })
}

pub fn home() -> String {
    let (port, token) = address();
    format!("http://127.0.0.1:{port}/{token}/")
}

fn listeners() -> &'static Mutex<Vec<mpsc::Sender<String>>> {
    static LIST: OnceLock<Mutex<Vec<mpsc::Sender<String>>>> = OnceLock::new();
    LIST.get_or_init(Mutex::default)
}

/// Tells the page something.
pub fn say(kind: &str, value: &serde_json::Value) {
    let text = format!("data: {}\n\n", serde_json::json!({"kind": kind, "value": value}));
    listeners().lock().unwrap_or_else(PoisonError::into_inner).retain(|l| l.send(text.clone()).is_ok());
}

pub fn unescape(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let hex = |b: u8| (b as char).to_digit(16);
        if bytes[i] == b'%' && i + 2 < bytes.len() && let (Some(a), Some(b)) = (hex(bytes[i + 1]), hex(bytes[i + 2])) {
            out.push((a * 16 + b) as u8);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn serve(stream: TcpStream, port: u16, door: Door) -> io::Result<()> {
    let (main, token) = address();
    let own = format!("127.0.0.1:{port}");
    let page = format!("http://127.0.0.1:{main}");
    stream.set_nodelay(true)?;
    let mut input = BufReader::with_capacity(256 << 10, stream.try_clone()?);
    let mut output = stream;
    loop {
        let mut line = String::new();
        if (&mut input).take(64 << 10).read_line(&mut line)? == 0 {
            return Ok(());
        }
        let mut words = line.split(' ');
        let (method, target) = (words.next().unwrap_or_default().to_owned(), words.next().unwrap_or_default().to_owned());
        let (mut host, mut origin, mut length, mut range) = (String::new(), None, 0, None);
        for _ in 0..100 {
            let mut line = String::new();
            (&mut input).take(64 << 10).read_line(&mut line)?;
            let Some((name, value)) = line.trim_end().split_once(':') else { break };
            let value = value.trim();
            match name.to_ascii_lowercase().as_str() {
                "host" => host = value.into(),
                "origin" => origin = Some(value.to_owned()),
                "content-length" => length = value.parse().unwrap_or(usize::MAX),
                "range" => {
                    range = value.strip_prefix("bytes=").and_then(|r| r.split_once('-')).and_then(|(a, b)| Some((a.parse().ok()?, b.parse().ok())));
                }
                _ => {}
            }
        }
        let (path, query) = target.split_once('?').unwrap_or((&target, ""));
        let inside = path.strip_prefix('/').and_then(|p| p.strip_prefix(token.as_str())).and_then(|p| p.strip_prefix('/'));
        let foreign = origin.as_ref().is_some_and(|o| *o != page);
        let fits = |p: &str| match door {
            Door::Page => true,
            Door::Media => matches!(p, "file" | "frames") && method != "POST",
            Door::Calls => method == "POST" && origin.is_some(),
        };
        let Some(path) = inside.filter(|p| host == own && !foreign && length <= LARGEST_BODY && fits(p)) else {
            output.write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")?;
            return Ok(());
        };
        let query = query.split('&').filter_map(|p| p.split_once('=')).map(|(k, v)| (k.to_owned(), unescape(v))).collect();
        let request = Request { path: unescape(path), query, range, length };
        let mut body = (&mut input).take(length as u64);
        // Whatever goes wrong with one picture must not end the connection for the others.
        let answer = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| route(&method, &request, &mut body))).unwrap_or_else(|_| Answer::Error(500, "this file could not be handled".into()));
        io::copy(&mut body, &mut io::sink())?;
        if !send(&mut output, &request, answer, method == "HEAD")? {
            return Ok(());
        }
    }
}

fn route(method: &str, r: &Request, body: &mut dyn Read) -> Answer {
    if method == "POST" {
        let whole = |body: &mut dyn Read| {
            let mut data = Vec::with_capacity(r.length);
            body.read_to_end(&mut data).map(|_| data)
        };
        let done = match r.path.as_str() {
            "save" => whole(body).map_err(|e| e.to_string()).and_then(|d| media::save(r.get("q"), d)),
            "copy" => whole(body).map_err(|e| e.to_string()).and_then(|d| media::copy_picture(r.number("w") as usize, r.number("h") as usize, d)),
            "frame" => video::frame(r.get("id"), body),
            path => match path.strip_prefix("api/") {
                Some(name) => whole(body).map_err(|e| e.to_string()).and_then(|d| if d.is_empty() { Ok(serde_json::Value::Null) } else { serde_json::from_slice(&d).map_err(|e| e.to_string()) }).and_then(|v| api::call(name, &v)),
                None => return Answer::Error(404, "nothing here".into()),
            },
        };
        return match done {
            Ok(value) => Answer::Bytes("application/json", value.to_string().into_bytes()),
            Err(e) => Answer::Error(500, e),
        };
    }
    let path = Path::new(r.get("p"));
    match r.path.as_str() {
        "thumb" => media::thumb(path, r.number("s") as u32).map_or_else(|e| Answer::Error(404, e), |d| Answer::Bytes("image/jpeg", d)),
        "view" => media::view(path).map_or_else(|e| Answer::Error(404, e), Answer::File),
        "file" => Answer::File(r.get("p").into()),
        "strip" => video::strip(path, r.number("n") as u32, r.number("d")).map_or_else(|e| Answer::Error(404, e), |d| Answer::Bytes("image/jpeg", d)),
        "still" => video::still(path, r.number("t"), 0).map_or_else(|e| Answer::Error(404, e), |d| Answer::Bytes("image/png", d)),
        "peaks" => video::peaks(path).map_or_else(|e| Answer::Error(404, e), |d| Answer::Bytes("application/octet-stream", d)),
        "frames" => video::frames(r),
        "events" => {
            let (tell, hear) = mpsc::channel();
            listeners().lock().unwrap_or_else(PoisonError::into_inner).push(tell);
            Answer::Stream(Box::new(move |out| {
                loop {
                    match hear.recv_timeout(Duration::from_secs(20)) {
                        Ok(text) => out.write_all(text.as_bytes())?,
                        // Shows whether the page is still there.
                        Err(mpsc::RecvTimeoutError::Timeout) => out.write_all(b": \n\n")?,
                        Err(mpsc::RecvTimeoutError::Disconnected) => return Ok(()),
                    }
                    out.flush()?;
                }
            }))
        }
        name => {
            let name = if name.is_empty() { "index.html" } else { name };
            UI.iter().find(|(n, _)| *n == name).map_or_else(|| Answer::Error(404, "nothing here".into()), |(n, data)| Answer::Bytes(kind(n), data.to_vec()))
        }
    }
}

pub fn kind(name: &str) -> &'static str {
    match name.rsplit('.').next().unwrap_or_default().to_ascii_lowercase().as_str() {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" | "jfif" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "svg" => "image/svg+xml",
        "woff2" => "font/woff2",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "mkv" => "video/x-matroska",
        "ogv" => "video/ogg",
        "mp3" => "audio/mpeg",
        "m4a" | "aac" => "audio/mp4",
        "wav" => "audio/wav",
        "ogg" | "opus" => "audio/ogg",
        "flac" => "audio/flac",
        _ => "application/octet-stream",
    }
}

/// Says whether the connection can be used again.
fn send(out: &mut TcpStream, r: &Request, answer: Answer, head: bool) -> io::Result<bool> {
    let common = format!("Referrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nAccept-Ranges: bytes\r\nAccess-Control-Allow-Origin: http://127.0.0.1:{}\r\n", address().0);
    match answer {
        Answer::Bytes(kind, data) => {
            // Thumbnails carry the time of the file in their address, so they never go out of date.
            let keep = if matches!(r.path.as_str(), "thumb" | "strip") { "private, max-age=604800, immutable" } else { "no-store" };
            write!(out, "HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nCache-Control: {keep}\r\nContent-Security-Policy: {CSP}\r\n{common}\r\n", data.len())?;
            if !head {
                out.write_all(&data)?;
            }
            Ok(true)
        }
        Answer::Error(status, text) => {
            write!(out, "HTTP/1.1 {status} Error\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\n{common}\r\n", text.len())?;
            out.write_all(text.as_bytes())?;
            Ok(true)
        }
        Answer::File(path) => {
            let opened = File::open(&path).and_then(|f| f.metadata().map(|m| (f, m)));
            let Ok((mut file, about)) = opened else { return send(out, r, Answer::Error(404, "the file is gone".into()), head) };
            let size = about.len();
            let (from, to) = match r.range {
                Some((from, to)) if from < size => (from, to.unwrap_or(u64::MAX).min(size - 1) + 1),
                Some(_) => {
                    write!(out, "HTTP/1.1 416 Range\r\nContent-Range: bytes */{size}\r\nContent-Length: 0\r\n\r\n")?;
                    return Ok(true);
                }
                None => (0, size),
            };
            let status = if r.range.is_some() { format!("206 Partial Content\r\nContent-Range: bytes {from}-{}/{size}", to.max(1) - 1) } else { "200 OK".into() };
            // An SVG may hold scripts. As a picture they never run, and here they cannot either.
            write!(out, "HTTP/1.1 {status}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\n{common}\r\n", kind(&path), to - from)?;
            if !head {
                file.seek(SeekFrom::Start(from))?;
                let sent = io::copy(&mut file.take(to - from), out)?;
                return Ok(sent == to - from);
            }
            Ok(true)
        }
        Answer::Stream(work) => {
            let kind = if r.path == "events" { "text/event-stream" } else { "application/octet-stream" };
            write!(out, "HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nCache-Control: no-store\r\nConnection: close\r\n{common}\r\n")?;
            out.flush()?;
            work(out)?;
            Ok(false)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ask(text: &str) -> String {
        ask_at(address().0, text)
    }

    fn ask_at(port: u16, text: &str) -> String {
        let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        stream.write_all(text.as_bytes()).unwrap();
        stream.set_read_timeout(Some(Duration::from_millis(300))).unwrap();
        let (mut reply, mut n) = (vec![0; 1 << 20], 0);
        while let Ok(more @ 1..) = stream.read(&mut reply[n..]) {
            n += more;
        }
        String::from_utf8_lossy(&reply[..n]).into_owned()
    }

    #[test]
    fn only_the_own_page_gets_answers() {
        let (port, token) = address();
        let own = format!("Host: 127.0.0.1:{port}\r\n");
        assert!(ask(&format!("GET /{token}/ HTTP/1.1\r\n{own}\r\n")).starts_with("HTTP/1.1 200"));
        assert!(ask(&format!("GET / HTTP/1.1\r\n{own}\r\n")).starts_with("HTTP/1.1 403"));
        assert!(ask(&format!("GET /{token}/ HTTP/1.1\r\nHost: evil.example:{port}\r\n\r\n")).starts_with("HTTP/1.1 403"));
        let door: u16 = doors()[0].split([':', '/']).nth(4).unwrap().parse().unwrap();
        for path in ["", "events", "api/start"] {
            assert!(ask_at(door, &format!("GET /{token}/{path} HTTP/1.1\r\nHost: 127.0.0.1:{door}\r\n\r\n")).starts_with("HTTP/1.1 403"));
        }
        let calls: u16 = calls().split([':', '/']).nth(4).unwrap().parse().unwrap();
        let call = |origin: &str| ask_at(calls, &format!("POST /{token}/api/companions HTTP/1.1\r\nHost: 127.0.0.1:{calls}\r\n{origin}Content-Length: 0\r\n\r\n"));
        assert!(call(&format!("Origin: http://127.0.0.1:{port}\r\n")).starts_with("HTTP/1.1 200"));
        assert!(call("").starts_with("HTTP/1.1 403") && call("Origin: https://evil.example\r\n").starts_with("HTTP/1.1 403"));
        assert!(ask(&format!("GET /{token}/ HTTP/1.1\r\n{own}Origin: https://evil.example\r\n\r\n")).starts_with("HTTP/1.1 403"));
    }

    #[test]
    fn parts_of_files() {
        let (port, token) = address();
        let file = std::env::temp_dir().join(format!("ingun-range-{}", std::process::id()));
        std::fs::write(&file, "0123456789").unwrap();
        let get = |range: &str| ask(&format!("GET /{token}/file?p={} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nRange: bytes={range}\r\n\r\n", file.display()));
        assert!(get("2-4").contains("Content-Range: bytes 2-4/10") && get("2-4").ends_with("\r\n\r\n234"));
        assert!(get("7-").ends_with("\r\n\r\n789"));
        assert!(get("10-").starts_with("HTTP/1.1 416"));
        let _ = std::fs::remove_file(file);
    }

    #[test]
    fn addresses_are_read() {
        assert_eq!(unescape("a%20b%E0%B8%81%2"), "a bก%2");
    }
}
