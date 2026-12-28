//! New versions: what the latest one is, fetching it, and putting it in place.
//!
//! The list and the files come from the releases of the project on GitHub over HTTPS, and a file is only used when its
//! size and SHA-256 are those in the list.

use crate::{files, server, system};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
const PAGE: &str = "https://github.com/erkawit/ingun-photo/releases";
/// The list of the desktop versions. `package/update.py` writes it.
const LIST: &str = "update-desktop.json";
const LARGEST: u64 = 300 << 20;

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct Asset {
    name: String,
    size: u64,
    sha256: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Release {
    version: String,
    date: String,
    /// What is new, by language: `{"th": ["…"], "en": ["…"]}`.
    notes: Value,
    files: HashMap<String, Asset>,
}

fn number(version: &str) -> Option<[u32; 3]> {
    version.split('.').map(|p| p.parse().ok()).collect::<Option<Vec<u32>>>()?.try_into().ok()
}

fn newer(a: &str, b: &str) -> bool {
    matches!((number(a), number(b)), (Some(a), Some(b)) if a > b)
}

/// Which file of a release belongs to this copy of the app.
fn kind() -> &'static str {
    if cfg!(windows) {
        let own = std::env::current_exe().ok();
        // The setup program leaves its uninstaller beside the app.
        let installed = own.is_some_and(|p| p.with_file_name("unins000.exe").is_file());
        return if installed { "windows" } else { "windows-portable" };
    }
    if cfg!(target_os = "macos") {
        return "macos";
    }
    let beside = std::env::current_exe().and_then(fs::canonicalize).and_then(|p| fs::read_to_string(p.with_file_name("package"))).unwrap_or_default();
    match (beside.trim(), cfg!(target_arch = "aarch64")) {
        ("deb", false) => "linux-deb-x64",
        ("deb", true) => "linux-deb-arm64",
        ("rpm", false) => "linux-rpm-x64",
        ("rpm", true) => "linux-rpm-arm64",
        (_, false) => "linux-tar-x64",
        (_, true) => "linux-tar-arm64",
    }
}

fn asset(r: &Release) -> Option<&Asset> {
    let plain = |n: &str| !n.is_empty() && !n.starts_with('.') && n.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b));
    r.files.get(kind()).filter(|a| plain(&a.name) && (1..=LARGEST).contains(&a.size) && a.sha256.len() == 64)
}

fn curl(url: &str, to: &Path, most: u64) -> Command {
    let mut c = Command::new(system::curl());
    // -q comes first and keeps a configuration file of the user out of this.
    c.args(["-q", "--fail", "--silent", "--location", "--max-redirs", "5", "--connect-timeout", "20", "--speed-limit", "500", "--speed-time", "60"]);
    if !cfg!(feature = "testing") {
        c.args(["--proto", "=https", "--proto-redir", "=https", "--tlsv1.2"]);
    }
    c.args(["--user-agent", "IngUn-Photos", "--max-filesize", &most.to_string(), "--output"]).arg(to).arg(url);
    c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    system::quietly(&mut c);
    c
}

fn base() -> String {
    std::env::var("INGUN_UPDATES").ok().filter(|_| cfg!(feature = "testing")).unwrap_or_else(|| PAGE.into())
}

fn folder() -> PathBuf {
    files::home().join("update")
}

/// Asks for the latest release. Blocks.
pub fn look() -> Result<Value, String> {
    let list = folder().join("list.part");
    fs::create_dir_all(folder()).map_err(|e| e.to_string())?;
    let done = curl(&format!("{}/latest/download/{LIST}", base()), &list, 1 << 20).status().map_err(|e| e.to_string())?;
    let text = fs::read(&list);
    let _ = fs::remove_file(&list);
    // 22 is the answer of curl when the page is not there: nothing was released yet.
    if done.code() == Some(22) {
        return Ok(json!({"new": false}));
    }
    if !done.success() {
        return Err("offline".into());
    }
    let r: Release = serde_json::from_slice(&text.map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    if !newer(&r.version, VERSION) {
        return Ok(json!({"new": false}));
    }
    files::store("update/release.json", &r);
    let size = asset(&r).map(|a| a.size);
    Ok(json!({"new": true, "version": r.version, "date": r.date, "notes": r.notes, "size": size, "page": format!("{PAGE}/tag/v{}", r.version)}))
}

static STOP: AtomicBool = AtomicBool::new(false);

pub fn stop() {
    STOP.store(true, Ordering::SeqCst);
}

fn verify(path: &Path, asset: &Asset) -> Result<(), String> {
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    let (mut hash, mut size, mut block) = (Sha256::new(), 0, vec![0; 256 << 10]);
    loop {
        let n = file.read(&mut block).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        size += n as u64;
        hash.update(&block[..n]);
    }
    let hash: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if size == asset.size && hash.eq_ignore_ascii_case(&asset.sha256) { Ok(()) } else { Err("damaged".into()) }
}

/// Fetches the new version, and says how far it is. Blocks.
pub fn load() -> Result<PathBuf, String> {
    STOP.store(false, Ordering::SeqCst);
    let r: Release = files::load("update/release.json");
    let asset = asset(&r).ok_or("no file for this system")?;
    let (part, path) = (folder().join("file.part"), folder().join(&asset.name));
    if verify(&path, asset).is_ok() {
        return Ok(path);
    }
    // The version is in the address, so a release made meanwhile cannot be mixed up with this one.
    let mut transfer = curl(&format!("{}/download/v{}/{}", base(), r.version, asset.name), &part, asset.size).spawn().map_err(|e| e.to_string())?;
    let ended = loop {
        if let Some(status) = transfer.try_wait().map_err(|e| e.to_string())? {
            break status;
        }
        if STOP.load(Ordering::SeqCst) {
            let _ = transfer.kill();
            let _ = transfer.wait();
            let _ = fs::remove_file(&part);
            return Err("stopped".into());
        }
        server::say("update", &json!({"done": part.metadata().map_or(0, |m| m.len()), "all": asset.size}));
        std::thread::sleep(Duration::from_millis(200));
    };
    if !ended.success() {
        return Err("offline".into());
    }
    verify(&part, asset).inspect_err(|_| drop(fs::remove_file(&part)))?;
    fs::rename(&part, &path).map_err(|e| e.to_string())?;
    Ok(path)
}

/// Puts the new version in place. When this gives a command, the app ends and that opens the new one.
pub fn install(path: &Path) -> Result<Option<Command>, String> {
    let r: Release = files::load("update/release.json");
    verify(path, asset(&r).ok_or("no file for this system")?)?;
    system_install(path).map_err(|e| e.to_string())
}

/// Opens the app again once this process has ended.
#[cfg(unix)]
fn again(what: &Path) -> Command {
    let mut next = Command::new("/bin/sh");
    let open = if cfg!(target_os = "macos") { "exec /usr/bin/open \"$1\"" } else { "exec \"$1\"" };
    next.args(["-c", &format!("while kill -0 $0 2>/dev/null; do sleep 0.2; done; {open}")]).arg(std::process::id().to_string()).arg(what);
    next
}

#[cfg(windows)]
fn system_install(path: &Path) -> std::io::Result<Option<Command>> {
    if kind() == "windows" {
        // It waits for the app to end, shows how far it is, and opens the new version.
        let mut next = Command::new(path);
        next.args(["/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/UPDATE"]);
        return Ok(Some(next));
    }
    // The portable copy is a ZIP file, which the person unpacks to where they want it.
    let _ = system::reveal(path);
    Ok(None)
}

#[cfg(unix)]
fn run(c: &mut Command) -> std::io::Result<()> {
    let status = c.stdout(Stdio::null()).stderr(Stdio::null()).status()?;
    if status.success() { Ok(()) } else { Err(std::io::Error::other(format!("{c:?} ended with {status}"))) }
}

#[cfg(target_os = "macos")]
fn system_install(path: &Path) -> std::io::Result<Option<Command>> {
    let own = std::env::current_exe()?;
    let app = own.ancestors().nth(3).filter(|p| p.extension().is_some_and(|e| e == "app")).ok_or_else(|| std::io::Error::other("not in an app bundle"))?;
    let mount = path.with_extension("mounted");
    fs::create_dir_all(&mount)?;
    run(Command::new("/usr/bin/hdiutil").args(["attach", "-nobrowse", "-readonly", "-noautoopen", "-mountpoint"]).arg(&mount).arg(path))?;
    let (new, old) = (app.with_file_name(".new IngUn Photos.app"), app.with_file_name(".old IngUn Photos.app"));
    let done = (|| {
        for left in [&new, &old] {
            if left.exists() {
                fs::remove_dir_all(left)?;
            }
        }
        run(Command::new("/usr/bin/ditto").arg("--noqtn").arg(mount.join("IngUn Photos.app")).arg(&new))?;
        run(Command::new("/usr/bin/codesign").args(["--verify", "--strict"]).arg(&new))?;
        fs::rename(app, &old)?;
        fs::rename(&new, app).inspect_err(|_| drop(fs::rename(&old, app)))
    })();
    let _ = run(Command::new("/usr/bin/hdiutil").args(["detach", "-force"]).arg(&mount));
    let _ = fs::remove_dir_all(&new);
    done?;
    let _ = fs::remove_dir_all(&old);
    Ok(Some(again(app)))
}

#[cfg(target_os = "linux")]
fn system_install(path: &Path) -> std::io::Result<Option<Command>> {
    let own = fs::canonicalize(std::env::current_exe()?)?;
    let name = path.to_string_lossy();
    if name.ends_with(".deb") {
        // The system asks for the password of the administrator.
        run(Command::new("pkexec").args(["dpkg", "--install"]).arg(path))?;
    } else if name.ends_with(".rpm") {
        run(Command::new("pkexec").args(["rpm", "--upgrade"]).arg(path))?;
    } else {
        let place = own.parent().ok_or(std::io::ErrorKind::NotFound)?;
        let new = place.join(".new");
        let _ = fs::remove_dir_all(&new);
        fs::create_dir_all(&new)?;
        let done = run(Command::new("tar").arg("-xzf").arg(path).args(["--strip-components=1", "-C"]).arg(&new)).and_then(|()| {
            // The running program keeps its old file until it ends.
            for part in ["ffmpeg", "ingun-photos"] {
                fs::rename(new.join(part), place.join(part))?;
            }
            Ok(())
        });
        let _ = fs::remove_dir_all(&new);
        done?;
    }
    Ok(Some(again(&own)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions_are_compared_by_number() {
        assert!(newer("0.10.0", "0.9.0") && newer("1.0.0", "0.3.2"));
        assert!(!newer("1.0.0", "1.0.0") && !newer("newest", "0.3.2") && !newer("9.9", "0.3.2") && !newer("", "0.3.2"));
    }

    #[test]
    fn a_file_name_cannot_leave_the_folder() {
        let with = |name: &str| asset(&Release { files: [(kind().to_owned(), Asset { name: name.into(), size: 5, sha256: "0".repeat(64) })].into(), ..Release::default() }).is_some();
        assert!(with("IngUn-Photos-Setup-x64.exe"));
        assert!(!with("../a.exe") && !with(r"a\b.exe") && !with("") && !with("..") && !with("a b"));
    }

    #[test]
    fn a_changed_file_is_refused() {
        let path = std::env::temp_dir().join(format!("ingun-update-{}", std::process::id()));
        fs::write(&path, "hello").unwrap();
        let a = Asset { name: "a".into(), size: 5, sha256: "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824".into() };
        assert!(verify(&path, &a).is_ok());
        fs::write(&path, "hellO").unwrap();
        assert!(verify(&path, &a).is_err());
        let _ = fs::remove_file(path);
    }

    #[test]
    fn the_notes_belong_to_this_version() {
        let r: Value = serde_json::from_str(include_str!("../package/release.json")).unwrap();
        assert_eq!(r["version"], VERSION);
        assert!(["th", "en"].iter().all(|l| r["notes"][l].as_array().is_some_and(|n| !n.is_empty())));
    }
}
