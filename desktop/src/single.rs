//! One running app for each person. A second start gives its files to the first and ends.

use crate::files;
use std::{
    fs,
    io::{BufRead, BufReader, Read, Write},
    net::{Ipv4Addr, TcpListener, TcpStream},
    path::{Path, PathBuf},
    time::Duration,
};

/// False when a running app took over.
pub fn claim(folder: &Path, paths: &[PathBuf], on_files: impl Fn(Vec<PathBuf>) + Send + 'static) -> bool {
    let file = folder.join("instance");
    if let Ok(text) = fs::read_to_string(&file)
        && let Some((port, secret)) = text.split_once(' ')
        && let Ok(port) = port.parse::<u16>()
        && hand_over(port, secret, paths).is_some()
    {
        return false;
    }
    let Ok(listener) = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)) else { return true };
    let mut number = [0; 16];
    let (Ok(address), Ok(())) = (listener.local_addr(), getrandom::fill(&mut number)) else { return true };
    // Only who can read this person's files knows the secret.
    let secret = format!("{:032x}", u128::from_ne_bytes(number));
    if files::write(&file, format!("{} {secret}", address.port()).as_bytes()).is_err() {
        return true;
    }
    #[cfg(unix)]
    let _ = fs::set_permissions(&file, std::os::unix::fs::PermissionsExt::from_mode(0o600));
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
            let mut lines = BufReader::new((&stream).take(1 << 20)).lines().map_while(Result::ok);
            if lines.next().as_deref() == Some(secret.as_str()) {
                let paths = lines.take_while(|l| !l.is_empty()).map(PathBuf::from).collect();
                let _ = (&stream).write_all(b"ok");
                on_files(paths);
            }
        }
    });
    true
}

fn hand_over(port: u16, secret: &str, paths: &[PathBuf]) -> Option<()> {
    let mut stream = TcpStream::connect_timeout(&(Ipv4Addr::LOCALHOST, port).into(), Duration::from_millis(500)).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(2))).ok()?;
    let names: String = paths.iter().filter_map(|p| p.to_str()).filter(|p| !p.contains('\n')).map(|p| format!("{p}\n")).collect();
    stream.write_all(format!("{secret}\n{names}\n").as_bytes()).ok()?;
    let mut reply = [0; 2];
    stream.read_exact(&mut reply).ok()?;
    (&reply == b"ok").then_some(())
}
