//! Where the app keeps its own things, and careful writing.

use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs, io,
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

/// Settings, albums and originals.
pub fn home() -> PathBuf {
    if cfg!(feature = "testing") && let Some(folder) = std::env::var_os("INGUN_HOME") {
        return folder.into();
    }
    dirs::data_local_dir().unwrap_or_else(std::env::temp_dir).join("IngUn Photos")
}

/// What can be made again at any time.
pub fn cache() -> PathBuf {
    home().join("cache")
}

pub fn hash(data: &[u8]) -> String {
    Sha256::digest(data).iter().map(|b| format!("{b:02x}")).collect()
}

/// Milliseconds since 1970.
pub fn modified(about: &fs::Metadata) -> i64 {
    about.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as i64)
}

/// Writes beside the file first, so that a full disk or a crash never leaves half a picture.
pub fn write(path: &Path, data: &[u8]) -> io::Result<()> {
    let folder = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    fs::create_dir_all(folder)?;
    let mut number = [0; 6];
    getrandom::fill(&mut number).map_err(io::Error::other)?;
    let part = folder.join(format!(".ingun-{}.part", number.map(|b| format!("{b:02x}")).concat()));
    let done = fs::File::create(&part).and_then(|mut f| {
        io::Write::write_all(&mut f, data)?;
        f.sync_all()
    });
    done.and_then(|()| fs::rename(&part, path)).inspect_err(|_| drop(fs::remove_file(&part)))
}

pub fn load<T: DeserializeOwned + Default>(name: &str) -> T {
    let path = home().join(name);
    let Ok(data) = fs::read(&path) else { return T::default() };
    serde_json::from_slice(&data).unwrap_or_else(|e| {
        // Albums are work of the person, so a file that cannot be read is kept.
        eprintln!("cannot read {}: {e}", path.display());
        let _ = fs::rename(&path, path.with_extension("damaged"));
        T::default()
    })
}

pub fn store<T: Serialize>(name: &str, value: &T) {
    if let Err(e) = serde_json::to_vec(value).map_err(io::Error::from).and_then(|d| write(&home().join(name), &d)) {
        eprintln!("cannot write {name}: {e}");
    }
}

/// "a.jpg", or "a (2).jpg" when that is taken.
pub fn free(path: &Path) -> PathBuf {
    if !path.exists() {
        return path.into();
    }
    let stem = path.file_stem().unwrap_or_default().to_string_lossy();
    let end = path.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    (2..).map(|n| path.with_file_name(format!("{stem} ({n}){end}"))).find(|p| !p.exists()).expect("numbers do not end")
}

// ---- Originals of files that were written over ----

fn slot(path: &Path) -> PathBuf {
    home().join("originals").join(hash(path.to_string_lossy().as_bytes()))
}

/// The original of a file that this app changed.
pub fn original(path: &Path) -> Option<PathBuf> {
    let kept = slot(path).with_extension(path.extension().unwrap_or_default());
    kept.is_file().then_some(kept)
}

/// Keeps the first original only: later changes start from the same one.
pub fn keep_original(path: &Path) -> Result<(), String> {
    if original(path).is_some() {
        return Ok(());
    }
    let kept = slot(path).with_extension(path.extension().unwrap_or_default());
    fs::create_dir_all(kept.parent().expect("it is in a folder")).and_then(|()| fs::copy(path, &kept)).map(drop).map_err(|e| {
        let _ = fs::remove_file(&kept);
        format!("the original could not be kept, so nothing was changed: {e}")
    })
}

pub fn keep_recipe(path: &Path, recipe: &Value) {
    let _ = write(&slot(path).with_extension("recipe"), recipe.to_string().as_bytes());
}

pub fn recipe(path: &Path) -> Value {
    original(path).and_then(|_| fs::read(slot(path).with_extension("recipe")).ok()).and_then(|d| serde_json::from_slice(&d).ok()).unwrap_or_default()
}

pub fn restore(path: &Path) -> Result<(), String> {
    let kept = original(path).ok_or("there is no original")?;
    let data = fs::read(&kept).map_err(|e| e.to_string())?;
    write(path, &data).map_err(|e| e.to_string())?;
    forget_original(path);
    Ok(())
}

pub fn forget_original(path: &Path) {
    if let Some(kept) = original(path) {
        let _ = fs::remove_file(kept);
        let _ = fs::remove_file(slot(path).with_extension("recipe"));
    }
}

/// A file that got another name keeps its original.
pub fn moved(old: &Path, new: &Path) {
    if let Some(kept) = original(old) {
        let _ = fs::rename(kept, slot(new).with_extension(new.extension().unwrap_or_default()));
        let _ = fs::rename(slot(old).with_extension("recipe"), slot(new).with_extension("recipe"));
    }
}

fn each(folder: &Path, work: &mut impl FnMut(&Path, &fs::Metadata)) {
    for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
        let Ok(about) = entry.metadata() else { continue };
        if about.is_dir() { each(&entry.path(), work) } else { work(&entry.path(), &about) }
    }
}

pub fn cache_size() -> u64 {
    let mut size = 0;
    each(&cache(), &mut |_, a| size += a.len());
    size
}

/// Drops what was made long ago, the oldest first, once there is more than fits.
pub fn tidy(most: u64) {
    let mut all = Vec::new();
    each(&cache(), &mut |p, a| all.push((a.modified().unwrap_or(UNIX_EPOCH), a.len(), p.to_path_buf())));
    let mut size: u64 = all.iter().map(|f| f.1).sum();
    all.sort_unstable();
    let old = SystemTime::now() - Duration::from_secs(120 * 86_400);
    for (time, length, path) in all {
        if size <= most && time > old {
            break;
        }
        if fs::remove_file(path).is_ok() {
            size -= length;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_file_never_takes_the_place_of_another() {
        let folder = std::env::temp_dir().join(format!("ingun-files-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        let a = folder.join("a.b.jpg");
        assert_eq!(free(&a), a);
        write(&a, b"1").unwrap();
        write(&folder.join("a.b (2).jpg"), b"2").unwrap();
        assert_eq!(free(&a), folder.join("a.b (3).jpg"));
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 2, "nothing half written is left");
        fs::remove_dir_all(folder).unwrap();
    }
}
