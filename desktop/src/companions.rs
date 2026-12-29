//! The other IngUn apps on this computer. An app shows up by itself once it is installed, and nothing is given to it
//! before the person asks for that.

use std::{
    io,
    path::{Path, PathBuf},
    process::Command,
};

pub struct Companion {
    /// Also the last part of the app's identifier on a Mac, after `com.ingun.`.
    pub id: &'static str,
    /// The key its installer makes for uninstalling, which names the folder it is in (Windows).
    #[cfg_attr(not(windows), allow(dead_code))]
    key: &'static str,
    #[cfg_attr(not(windows), allow(dead_code))]
    exe: &'static str,
}

const ALL: [Companion; 4] = [
    Companion { id: "explorer", key: "{6E1E2B57-3C0C-4E0B-9C53-1A6E0F2D7A41}_is1", exe: "IngUnExplorer.exe" },
    Companion { id: "compress", key: "{2F0B6C1E-8D3A-4B57-9E43-7C51D0A9E6B2}_is1", exe: "IngUnCompress.exe" },
    Companion { id: "antivirus", key: "IngUn Antivirus_is1", exe: "IngUnAntivirus.exe" },
    Companion { id: "media", key: "{199D62D2-1FC2-4553-AC06-5BADB55EDD5D}_is1", exe: "IngUnMedia.exe" },
];

pub fn ready() -> Vec<&'static str> {
    ALL.iter().filter(|c| place(c).is_some()).map(|c| c.id).collect()
}

/// Gives files to an app. IngUn Explorer gets the folder they are in.
pub fn give(id: &str, paths: &[PathBuf]) -> Result<(), String> {
    let app = ALL.iter().find(|c| c.id == id).and_then(place).ok_or("missing")?;
    let mut what: Vec<&Path> = paths.iter().map(PathBuf::as_path).collect();
    if id == "explorer" {
        what = what.first().and_then(|p| p.parent()).into_iter().collect();
    }
    let option = match id {
        "compress" => Some("--compress"),
        "antivirus" => Some("--scan"),
        _ => None,
    };
    // Windows allows 32,767 characters for the whole command.
    if cfg!(windows) && what.iter().map(|p| p.as_os_str().len() + 3).sum::<usize>() > 31_000 {
        return Err("many".into());
    }
    open(&app, option, &what).map_err(|e| e.to_string())
}

#[cfg(windows)]
fn place(c: &Companion) -> Option<PathBuf> {
    let folder = crate::system::registry(&format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{}", c.key), "InstallLocation")?;
    Some(Path::new(&folder).join(c.exe)).filter(|p| p.is_file())
}

#[cfg(target_os = "macos")]
fn place(c: &Companion) -> Option<PathBuf> {
    // Every app of the family installs itself here, or in the folder of the person.
    let name = match c.id {
        "explorer" => "IngUn Explorer.app",
        "compress" => "IngUn Compress.app",
        "antivirus" => "IngUn Antivirus.app",
        _ => "IngUn Media.app",
    };
    [Some("/Applications".into()), dirs::home_dir().map(|h| h.join("Applications"))].into_iter().flatten().map(|f: PathBuf| f.join(name)).find(|p| p.is_dir())
}

#[cfg(target_os = "linux")]
fn place(c: &Companion) -> Option<PathBuf> {
    if cfg!(feature = "testing") && let Some(folder) = std::env::var_os("INGUN_COMPANIONS") {
        return Some(Path::new(&folder).join(c.id)).filter(|p| p.is_file());
    }
    let name = format!("ingun-{}", c.id);
    ["/usr/bin".into(), dirs::home_dir()?.join(".local/bin")].iter().map(|d: &PathBuf| d.join(&name)).find(|p| p.is_file())
}

fn open(app: &Path, option: Option<&str>, what: &[&Path]) -> io::Result<()> {
    if cfg!(target_os = "macos") {
        // The apps get the files from the system and find out themselves what to do with them.
        return Command::new("/usr/bin/open").arg("-a").arg(app).args(what).spawn().map(drop);
    }
    let mut c = Command::new(app);
    if cfg!(windows) && let Some(folder) = app.parent() {
        c.current_dir(folder);
    }
    c.args(option).args(what).spawn().map(drop)
}
