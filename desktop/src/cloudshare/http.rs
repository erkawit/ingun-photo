//! Just enough HTTP/1.1 for CloudShare, over the encrypted link.

use std::io::{self, BufRead, Read, Write};

pub struct Head {
    pub method: String,
    /// Path and query, exactly as they came.
    pub target: String,
    pub headers: Vec<(String, String)>,
}

impl Head {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
    }

    pub fn path(&self) -> &str {
        self.target.split_once('?').map_or(self.target.as_str(), |(p, _)| p)
    }

    /// One value of the query, decoded.
    pub fn query(&self, key: &str) -> Option<String> {
        let q = self.target.split_once('?')?.1;
        q.split('&').filter_map(|p| p.split_once('=')).find(|(k, _)| decode(k) == key).map(|(_, v)| decode(v))
    }

    /// How the body is framed.
    pub fn body(&self) -> Body {
        if self.header("transfer-encoding").is_some_and(|v| v.to_ascii_lowercase().contains("chunked")) {
            Body::Chunked
        } else {
            match self.header("content-length").map(str::parse::<u64>) {
                Some(Ok(n)) => Body::Length(n),
                Some(Err(_)) => Body::Bad,
                None => Body::Length(0),
            }
        }
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Body {
    Length(u64),
    Chunked,
    Bad,
    /// A response that ends with the connection.
    UntilClosed,
}

fn line(r: &mut impl BufRead) -> io::Result<Option<String>> {
    let mut l = Vec::new();
    if r.take(16 << 10).read_until(b'\n', &mut l)? == 0 {
        return Ok(None);
    }
    if !l.ends_with(b"\n") {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "line too long"));
    }
    Ok(Some(String::from_utf8_lossy(&l).trim_end_matches(['\r', '\n']).to_owned()))
}

fn headers(r: &mut impl BufRead) -> io::Result<Vec<(String, String)>> {
    let mut list = Vec::new();
    loop {
        let l = line(r)?.ok_or(io::ErrorKind::UnexpectedEof)?;
        if l.is_empty() {
            return Ok(list);
        }
        if list.len() > 100 {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "too many headers"));
        }
        if let Some((k, v)) = l.split_once(':') {
            list.push((k.trim().to_owned(), v.trim().to_owned()));
        }
    }
}

/// The next request on the connection; None when the other side closed it.
pub fn read_request(r: &mut impl BufRead) -> io::Result<Option<Head>> {
    let Some(first) = line(r)? else { return Ok(None) };
    let mut words = first.split(' ');
    let (method, target) = (words.next().unwrap_or_default().to_owned(), words.next().unwrap_or_default().to_owned());
    if method.is_empty() || !target.starts_with('/') {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "not a request"));
    }
    Ok(Some(Head { method, target, headers: headers(r)? }))
}

/// Reads one body in pieces.
pub struct BodyReader<'a, R: BufRead> {
    inner: &'a mut R,
    kind: Body,
    left: u64,
    done: bool,
}

impl<'a, R: BufRead> BodyReader<'a, R> {
    pub fn new(inner: &'a mut R, kind: Body) -> Self {
        let left = if let Body::Length(n) = kind { n } else { 0 };
        BodyReader { inner, kind, left, done: matches!(kind, Body::Length(0) | Body::Bad) }
    }

    pub fn drain(&mut self) -> io::Result<()> {
        io::copy(self, &mut io::sink()).map(drop)
    }
}

impl<R: BufRead> Read for BodyReader<'_, R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if self.done || buf.is_empty() {
            return Ok(0);
        }
        match self.kind {
            Body::Length(_) => {
                let most = buf.len().min(usize::try_from(self.left).unwrap_or(usize::MAX));
                let n = self.inner.read(&mut buf[..most])?;
                if n == 0 {
                    return Err(io::ErrorKind::UnexpectedEof.into());
                }
                self.left -= n as u64;
                self.done = self.left == 0;
                Ok(n)
            }
            Body::UntilClosed => {
                let n = self.inner.read(buf)?;
                self.done = n == 0;
                Ok(n)
            }
            Body::Chunked => {
                if self.left == 0 {
                    let size = line(self.inner)?.ok_or(io::ErrorKind::UnexpectedEof)?;
                    let size = u64::from_str_radix(size.split(';').next().unwrap_or_default().trim(), 16).map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "bad chunk"))?;
                    if size == 0 {
                        // Trailers, then the empty line.
                        while !line(self.inner)?.ok_or(io::ErrorKind::UnexpectedEof)?.is_empty() {}
                        self.done = true;
                        return Ok(0);
                    }
                    self.left = size;
                }
                let most = buf.len().min(usize::try_from(self.left).unwrap_or(usize::MAX));
                let n = self.inner.read(&mut buf[..most])?;
                if n == 0 {
                    return Err(io::ErrorKind::UnexpectedEof.into());
                }
                self.left -= n as u64;
                if self.left == 0 {
                    line(self.inner)?;
                }
                Ok(n)
            }
            Body::Bad => Ok(0),
        }
    }
}

pub fn reason(status: u16) -> &'static str {
    match status {
        200 => "OK",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        409 => "Conflict",
        _ => "Error",
    }
}

pub fn respond(w: &mut impl Write, status: u16, kind: &str, body: &[u8]) -> io::Result<()> {
    write!(w, "HTTP/1.1 {status} {}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\n\r\n", reason(status), body.len())?;
    w.write_all(body)?;
    w.flush()
}

/// Encodes a value for a query the way Dart does, so that both ends sign the same text.
pub fn encode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => out.push(b as char),
            b' ' => out.push('+'),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

pub fn decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let hex = |b: u8| (b as char).to_digit(16);
        if bytes[i] == b'%' && i + 2 < bytes.len() && let (Some(a), Some(b)) = (hex(bytes[i + 1]), hex(bytes[i + 2])) {
            out.push((a * 16 + b) as u8);
            i += 3;
        } else {
            out.push(if bytes[i] == b'+' { b' ' } else { bytes[i] });
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// What came back from the other device.
pub struct Response {
    pub status: u16,
    pub body: Vec<u8>,
}

/// One request on a fresh connection, with a body of known length from [body].
#[allow(clippy::too_many_arguments)]
pub fn request(link: &mut (impl Read + Write), method: &str, host: &str, port: u16, target: &str, extra: &[(&str, String)], length: u64, body: &mut dyn Read) -> io::Result<Response> {
    let mut head = format!("{method} {target} HTTP/1.1\r\nHost: {host}:{port}\r\nContent-Length: {length}\r\nConnection: close\r\n");
    for (k, v) in extra {
        head.push_str(&format!("{k}: {v}\r\n"));
    }
    head.push_str("\r\n");
    link.write_all(head.as_bytes())?;
    let sent = io::copy(&mut body.take(length), link)?;
    if sent != length {
        return Err(io::Error::new(io::ErrorKind::UnexpectedEof, "the file got shorter"));
    }
    link.flush()?;
    let mut r = io::BufReader::new(link);
    let first = line(&mut r)?.ok_or(io::ErrorKind::UnexpectedEof)?;
    let status = first.split(' ').nth(1).and_then(|s| s.parse().ok()).ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "not an answer"))?;
    let head = Head { method: String::new(), target: String::new(), headers: headers(&mut r)? };
    let kind = if head.header("transfer-encoding").is_some() || head.header("content-length").is_some() { head.body() } else { Body::UntilClosed };
    let mut out = Vec::new();
    BodyReader::new(&mut r, kind).take(1 << 20).read_to_end(&mut out).or_else(|e| if kind == Body::UntilClosed { Ok(0) } else { Err(e) })?;
    Ok(Response { status, body: out })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn query_round_trip() {
        let v = "/ภาพ ฉัน+1%.jpg";
        let t = format!("/file?path={}&start=0", encode(v));
        let h = Head { method: "PUT".into(), target: t, headers: vec![] };
        assert_eq!(h.query("path").as_deref(), Some(v));
        assert_eq!(h.query("start").as_deref(), Some("0"));
        assert_eq!(h.path(), "/file");
    }

    #[test]
    fn chunked_body() {
        let mut data = io::Cursor::new(b"4\r\nWiki\r\n5;x=1\r\npedia\r\n0\r\n\r\nNEXT".to_vec());
        let mut out = String::new();
        BodyReader::new(&mut data, Body::Chunked).read_to_string(&mut out).unwrap();
        assert_eq!(out, "Wikipedia");
        let mut rest = String::new();
        data.read_to_string(&mut rest).unwrap();
        assert_eq!(rest, "NEXT");
    }
}
