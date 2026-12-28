//! The library: which pictures and videos there are, and what the person noted about them.
//!
//! Files stay where they are. The app only remembers folders, and keeps albums, favourites and labels beside them.

use crate::{
    files,
    media::{self, Kind, Notes},
    server,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::{
        Mutex, OnceLock, PoisonError,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
    time::{Duration, Instant},
};

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Item {
    pub path: String,
    pub size: u64,
    pub modified: i64,
    #[serde(flatten)]
    pub notes: Notes,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Album {
    pub id: u64,
    pub name: String,
    pub items: Vec<String>,
}

/// What the person made. It is written at once.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Own {
    pub folders: Option<Vec<String>>,
    pub favourites: BTreeSet<String>,
    pub hidden: BTreeSet<String>,
    pub labels: BTreeMap<String, BTreeSet<String>>,
    pub stars: BTreeMap<String, u8>,
    pub albums: Vec<Album>,
}

#[derive(Default)]
struct Library {
    items: Vec<Item>,
    own: Own,
}

const INDEX: &str = "index.json";
const OWN: &str = "library.json";

fn library() -> &'static Mutex<Library> {
    static ONE: OnceLock<Mutex<Library>> = OnceLock::new();
    ONE.get_or_init(|| Mutex::new(Library { items: files::load(INDEX), own: files::load(OWN) }))
}

fn with<T>(work: impl FnOnce(&mut Library) -> T) -> T {
    work(&mut library().lock().unwrap_or_else(PoisonError::into_inner))
}

fn change(work: impl FnOnce(&mut Own)) {
    let own = with(|l| {
        work(&mut l.own);
        l.own.clone()
    });
    files::store(OWN, &own);
}

pub fn folders() -> Vec<String> {
    with(|l| l.own.folders.clone()).unwrap_or_else(|| {
        // Tests must never look through the real pictures.
        if cfg!(feature = "testing") && std::env::var_os("INGUN_HOME").is_some() {
            return Vec::new();
        }
        [dirs::picture_dir(), dirs::video_dir()].into_iter().flatten().filter(|p| p.is_dir()).map(|p| p.to_string_lossy().into_owned()).collect()
    })
}

pub fn set_folders(list: Vec<String>) {
    // A folder inside another one is there already.
    let mut kept: Vec<String> = Vec::new();
    for f in &list {
        let inside = list.iter().any(|o| o != f && Path::new(f).starts_with(o));
        if !inside && !kept.contains(f) {
            kept.push(f.clone());
        }
    }
    change(|o| o.folders = Some(kept));
}

/// Everything for the page, with the items as short rows.
pub fn all() -> Value {
    let folders = folders();
    with(|l| {
        let rows: Vec<Value> = l
            .items
            .iter()
            .map(|i| {
                let video = media::kind(Path::new(&i.path)) == Some(Kind::Video);
                json!([i.path, i.size, i.modified, i.notes.taken, i.notes.w, i.notes.h, i.notes.camera, i.notes.place, if video { i.notes.seconds.max(0.01) } else { 0.0 }])
            })
            .collect();
        json!({"items": rows, "folders": folders, "own": l.own})
    })
}

fn is_ours(entry: &walkdir::DirEntry) -> bool {
    let name = entry.file_name().to_string_lossy();
    // Hidden folders, and folders that programs keep for themselves.
    entry.depth() == 0 || !(name.starts_with('.') || name.starts_with('$') || matches!(name.as_ref(), "node_modules" | "System Volume Information") || name.ends_with(".photoslibrary") || name.ends_with(".app"))
}

/// One folder, for looking at files that are not in the library.
pub fn folder(path: &Path) -> Vec<Item> {
    let mut list: Vec<Item> = walkdir::WalkDir::new(path).max_depth(1).into_iter().filter_entry(is_ours).flatten().filter_map(|e| found(&e)).collect();
    list.sort_by_key(|i| i.path.to_lowercase());
    list
}

fn found(entry: &walkdir::DirEntry) -> Option<Item> {
    if !entry.file_type().is_file() || !matches!(media::kind(entry.path()), Some(Kind::Picture | Kind::Raw | Kind::Video)) {
        return None;
    }
    let about = entry.metadata().ok()?;
    Some(Item { path: entry.path().to_str()?.to_owned(), size: about.len(), modified: files::modified(&about), notes: Notes::default() })
}

/// Looks for new, changed and lost files. Blocks. Only files that changed are opened.
pub fn scan() {
    static BUSY: AtomicBool = AtomicBool::new(false);
    static AGAIN: AtomicBool = AtomicBool::new(false);
    AGAIN.store(true, Ordering::SeqCst);
    if BUSY.swap(true, Ordering::SeqCst) {
        return;
    }
    while AGAIN.swap(false, Ordering::SeqCst) {
        scan_once();
    }
    BUSY.store(false, Ordering::SeqCst);
}

fn scan_once() {
    let folders = folders();
    let known: HashMap<String, Item> = with(|l| l.items.iter().map(|i| (i.path.clone(), i.clone())).collect());
    let mut list = Vec::new();
    let mut seen = HashSet::new();
    for f in &folders {
        // A drive that is not plugged in: what was there is still known.
        if !Path::new(f).is_dir() {
            list.extend(known.values().filter(|i| Path::new(&i.path).starts_with(f)).cloned());
            continue;
        }
        for entry in walkdir::WalkDir::new(f).into_iter().filter_entry(is_ours).flatten() {
            if let Some(mut item) = found(&entry) && seen.insert(item.path.clone()) {
                if let Some(old) = known.get(&item.path).filter(|o| o.size == item.size && o.modified == item.modified) {
                    item.notes = old.notes.clone();
                }
                list.push(item);
            }
        }
    }
    let new: Vec<usize> = (0..list.len()).filter(|i| known.get(&list[*i].path).is_none_or(|o| o.size != list[*i].size || o.modified != list[*i].modified)).collect();
    let lost = list.len() - new.len() != known.len();
    if new.is_empty() && !lost {
        return;
    }
    // The page can show them while their dates are still being read.
    with(|l| l.items = list.clone());
    server::say("library", &json!({"reading": new.len()}));
    let (next, done) = (AtomicUsize::new(0), Mutex::new(Vec::with_capacity(new.len())));
    std::thread::scope(|s| {
        for _ in 0..std::thread::available_parallelism().map_or(2, |n| n.get().clamp(1, 8)) {
            s.spawn(|| {
                while let Some(i) = new.get(next.fetch_add(1, Ordering::Relaxed)) {
                    let path = Path::new(&list[*i].path);
                    let notes = std::panic::catch_unwind(|| media::notes(path)).unwrap_or_default();
                    done.lock().unwrap_or_else(PoisonError::into_inner).push((*i, notes));
                }
            });
        }
        let mut last = Instant::now();
        while done.lock().unwrap_or_else(PoisonError::into_inner).len() < new.len() {
            std::thread::sleep(Duration::from_millis(30));
            if last.elapsed() > Duration::from_millis(400) {
                last = Instant::now();
                server::say("reading", &json!({"done": done.lock().unwrap_or_else(PoisonError::into_inner).len(), "all": new.len()}));
            }
        }
    });
    for (i, notes) in done.into_inner().unwrap_or_else(PoisonError::into_inner) {
        list[i].notes = notes;
    }
    with(|l| {
        // Files that were deleted or renamed in the app meanwhile.
        let now: HashSet<&str> = l.items.iter().map(|i| i.path.as_str()).collect();
        list.retain(|i| now.contains(i.path.as_str()));
        l.items = list.clone();
    });
    files::store(INDEX, &list);
    server::say("library", &json!({"reading": 0}));
}

/// Changes what the person noted: `{"what": "favourite", "paths": [...], "on": true}` and the like.
pub fn note(q: &Value) -> Result<Value, String> {
    let paths: Vec<String> = q["paths"].as_array().into_iter().flatten().filter_map(|p| p.as_str().map(str::to_owned)).collect();
    let on = q["on"] == json!(true);
    let name = q["name"].as_str().unwrap_or_default().trim().to_owned();
    let id = q["id"].as_u64().unwrap_or(0);
    let mut made = 0;
    let put = |set: &mut BTreeSet<String>, paths: Vec<String>| {
        for p in paths {
            if on { set.insert(p) } else { set.remove(&p) };
        }
    };
    let what = q["what"].as_str().unwrap_or_default().to_owned();
    if !matches!(what.as_str(), "favourite" | "hidden" | "label" | "stars" | "album-new" | "album-name" | "album-delete" | "album-items") {
        return Err(format!("unknown: {what}"));
    }
    change(|o| match what.as_str() {
        "favourite" => put(&mut o.favourites, paths),
        "hidden" => put(&mut o.hidden, paths),
        "label" if !name.is_empty() => {
            put(o.labels.entry(name).or_default(), paths);
            o.labels.retain(|_, p| !p.is_empty());
        }
        "stars" => {
            let n = q["stars"].as_u64().unwrap_or(0).min(5) as u8;
            for p in paths {
                if n == 0 { o.stars.remove(&p) } else { o.stars.insert(p, n) };
            }
        }
        "album-new" => {
            made = o.albums.iter().map(|a| a.id).max().unwrap_or(0) + 1;
            o.albums.push(Album { id: made, name, items: paths });
        }
        "album-name" => o.albums.iter_mut().filter(|a| a.id == id).for_each(|a| a.name.clone_from(&name)),
        "album-delete" => o.albums.retain(|a| a.id != id),
        "album-items" => {
            for a in o.albums.iter_mut().filter(|a| a.id == id) {
                a.items.retain(|i| !paths.contains(i));
                if on {
                    a.items.extend(paths.iter().cloned());
                }
            }
        }
        _ => {}
    });
    Ok(json!({"id": made}))
}

/// Another name for a file, everywhere.
fn renamed(old: &str, new: Option<&str>) {
    let known = with(|l| {
        match new {
            Some(new) => l.items.iter_mut().filter(|i| i.path == old).for_each(|i| i.path = new.to_owned()),
            None => l.items.retain(|i| i.path != old),
        }
        l.items.clone()
    });
    files::store(INDEX, &known);
    change(|o| {
        let swap = |set: &mut BTreeSet<String>| {
            if set.remove(old) && let Some(new) = new {
                set.insert(new.to_owned());
            }
        };
        swap(&mut o.favourites);
        swap(&mut o.hidden);
        o.labels.values_mut().for_each(swap);
        o.labels.retain(|_, p| !p.is_empty());
        if let Some(n) = o.stars.remove(old) && let Some(new) = new {
            o.stars.insert(new.to_owned(), n);
        }
        for a in &mut o.albums {
            match new {
                Some(new) => a.items.iter_mut().filter(|i| *i == old).for_each(|i| *i = new.to_owned()),
                None => a.items.retain(|i| i != old),
            }
        }
    });
}

pub fn rename(path: &Path, name: &str) -> Result<Value, String> {
    let name = name.trim();
    if name.is_empty() || name.starts_with('.') || name.chars().any(|c| "/\\:*?\"<>|".contains(c) || c.is_control()) {
        return Err("name".into());
    }
    let to = path.with_file_name(name);
    // Only the case of letters may change on systems that take both names for the same file.
    if to.exists() && to.to_string_lossy().to_lowercase() != path.to_string_lossy().to_lowercase() {
        return Err("exists".into());
    }
    fs::rename(path, &to).map_err(|e| e.to_string())?;
    files::moved(path, &to);
    renamed(&path.to_string_lossy(), Some(&to.to_string_lossy()));
    Ok(json!({"path": to}))
}

/// Moves files to the bin of the system, never deletes them for good.
pub fn delete(paths: &[PathBuf]) -> Result<Value, String> {
    let mut failed = Vec::new();
    for p in paths {
        match trash::delete(p) {
            Ok(()) => renamed(&p.to_string_lossy(), None),
            Err(e) => failed.push(format!("{}: {e}", p.display())),
        }
    }
    if failed.is_empty() { Ok(Value::Null) } else { Err(failed.join("\n")) }
}

/// Copies or moves files into a folder. Nothing there is written over.
pub fn bring(paths: &[PathBuf], to: &Path, take: bool) -> Result<Value, String> {
    let mut made = Vec::new();
    for p in paths {
        let Some(name) = p.file_name() else { continue };
        if p.parent() == Some(to) {
            continue;
        }
        let new = files::free(&to.join(name));
        if !(take && fs::rename(p, &new).is_ok()) {
            let time = p.metadata().and_then(|a| a.modified()).ok();
            fs::copy(p, &new).map_err(|e| format!("{}: {e}", p.display()))?;
            if let (Some(time), Ok(f)) = (time, fs::File::options().write(true).open(&new)) {
                let _ = f.set_modified(time);
            }
            if take && new.metadata().map(|a| a.len()).ok() == p.metadata().map(|a| a.len()).ok() {
                fs::remove_file(p).map_err(|e| format!("{}: {e}", p.display()))?;
            }
        }
        if take {
            files::moved(p, &new);
            renamed(&p.to_string_lossy(), Some(&new.to_string_lossy()));
        }
        made.push(new);
    }
    Ok(json!({"paths": made}))
}

/// Groups of the same picture: equal files, and those that look alike.
pub fn twins() -> Value {
    let items = with(|l| l.items.clone());
    let mut groups: Vec<Vec<&Item>> = Vec::new();
    let mut by_size: HashMap<u64, Vec<&Item>> = HashMap::new();
    items.iter().for_each(|i| by_size.entry(i.size).or_default().push(i));
    let mut used = HashSet::new();
    for same in by_size.values().filter(|s| s.len() > 1) {
        let mut by_hash: HashMap<String, Vec<&Item>> = HashMap::new();
        for i in same {
            if let Ok(data) = fs::read(&i.path) {
                by_hash.entry(files::hash(&data)).or_default().push(i);
            }
        }
        for g in by_hash.into_values().filter(|g| g.len() > 1) {
            used.extend(g.iter().map(|i| i.path.as_str()));
            groups.push(g);
        }
    }
    let equal = groups.len();
    let rest: Vec<&Item> = items.iter().filter(|i| !used.contains(i.path.as_str()) && matches!(media::kind(Path::new(&i.path)), Some(Kind::Picture | Kind::Raw))).collect();
    let (next, marks) = (AtomicUsize::new(0), Mutex::new(Vec::new()));
    std::thread::scope(|s| {
        for _ in 0..4 {
            s.spawn(|| {
                loop {
                    let n = next.fetch_add(1, Ordering::Relaxed);
                    let Some(i) = rest.get(n) else { break };
                    if n % 25 == 0 {
                        server::say("twins", &json!({"done": n, "all": rest.len()}));
                    }
                    if let Ok(m) = media::likeness(Path::new(&i.path)) {
                        marks.lock().unwrap_or_else(PoisonError::into_inner).push((n, m));
                    }
                }
            });
        }
    });
    let mut marks = marks.into_inner().unwrap_or_else(PoisonError::into_inner);
    marks.sort_unstable();
    let mut taken = vec![false; marks.len()];
    for a in 0..marks.len() {
        // A plain area looks like every other one.
        if taken[a] || marks[a].1.count_ones() < 6 || marks[a].1.count_zeros() < 6 {
            continue;
        }
        let mut g = vec![rest[marks[a].0]];
        for b in a + 1..marks.len() {
            let shape = |i: &Item| f64::from(i.notes.w.max(1)) / f64::from(i.notes.h.max(1));
            let (one, two) = (rest[marks[a].0], rest[marks[b].0]);
            if !taken[b] && (marks[a].1 ^ marks[b].1).count_ones() <= 4 && (shape(one) / shape(two) - 1.0).abs() < 0.04 {
                taken[b] = true;
                g.push(two);
            }
        }
        if g.len() > 1 {
            groups.push(g);
        }
    }
    // The largest first, because that is the one worth keeping.
    for g in &mut groups {
        g.sort_by_key(|i| std::cmp::Reverse((u64::from(i.notes.w) * u64::from(i.notes.h), i.size)));
    }
    json!(groups.iter().enumerate().map(|(n, g)| json!({"equal": n < equal, "paths": g.iter().map(|i| &i.path).collect::<Vec<_>>()})).collect::<Vec<_>>())
}
