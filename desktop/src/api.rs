//! What the page can ask for, one name for each thing.

use crate::{Msg, companions, files, library, media, server, system, tell, update, video};
use serde_json::{Value, json};
use std::{
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
};

/// What the app was started with, until the page asks for it.
pub static WISH: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());

fn paths(q: &Value) -> Vec<PathBuf> {
    q["paths"].as_array().into_iter().flatten().filter_map(|p| p.as_str().map(PathBuf::from)).collect()
}

/// Files that were given to the app: the first one is shown with its neighbours, a folder is opened.
pub fn given(paths: &[PathBuf]) -> Value {
    let Some(first) = paths.first() else { return Value::Null };
    let row = |i: &library::Item| json!([i.path, i.size, i.modified, 0, 0, 0, "", null, if media::kind(Path::new(&i.path)) == Some(media::Kind::Video) { 0.01 } else { 0.0 }]);
    if first.is_dir() {
        return json!({"folder": first, "items": library::folder(first).iter().map(row).collect::<Vec<_>>(), "show": null});
    }
    let items = if paths.len() > 1 {
        paths.iter().filter_map(|p| Some(library::Item { path: p.to_str()?.to_owned(), modified: p.metadata().map(|a| files::modified(&a)).ok()?, ..library::Item::default() })).collect()
    } else {
        first.parent().map(library::folder).unwrap_or_default()
    };
    json!({"folder": null, "items": items.iter().map(row).collect::<Vec<_>>(), "show": first})
}

pub fn call(name: &str, q: &Value) -> Result<Value, String> {
    let text = |key: &str| q[key].as_str().unwrap_or_default().to_owned();
    let path = || PathBuf::from(text("path"));
    let none = |()| Value::Null;
    match name {
        "start" => {
            std::thread::spawn(library::scan);
            let wish = std::mem::take(&mut *WISH.lock().unwrap_or_else(PoisonError::into_inner));
            let locale = system_language();
            Ok(json!({
                "version": update::VERSION, "system": std::env::consts::OS, "language": locale, "settings": files::load::<Value>("settings.json"),
                "library": library::all(), "companions": companions::ready(), "doors": server::doors(), "calls": server::calls(), "given": given(&wish), "engine": video::version().is_some(),
                "pictures": dirs::picture_dir().or_else(dirs::home_dir), "videos": dirs::video_dir().or_else(dirs::home_dir),
                "presets": files::load::<Value>("presets.json"),
            }))
        }
        "settings" => {
            files::store("settings.json", q);
            Ok(Value::Null)
        }
        "presets" => {
            files::store("presets.json", q);
            Ok(Value::Null)
        }
        "library" => Ok(library::all()),
        "scan" => {
            std::thread::spawn(library::scan);
            Ok(Value::Null)
        }
        "folders" => {
            library::set_folders(serde_json::from_value(q["folders"].clone()).map_err(|e| e.to_string())?);
            std::thread::spawn(library::scan);
            Ok(json!(library::folders()))
        }
        "note" => library::note(q),
        "rename" => library::rename(&path(), &text("name")),
        "delete" => library::delete(&paths(q)),
        "bring" => library::bring(&paths(q), Path::new(&text("to")), q["take"] == json!(true)),
        "twins" => Ok(library::twins()),
        "given" => Ok(given(&paths(q))),
        "details" => media::details(&path()),
        "turn" => {
            for p in paths(q) {
                media::turn(&p, q["right"] != json!(false))?;
            }
            Ok(Value::Null)
        }
        "recipe" => Ok(json!({"recipe": files::recipe(&path()), "original": files::original(&path())})),
        "restore" => files::restore(&path()).map(none),
        "free" => Ok(json!(files::free(&path()))),
        "paste" => media::paste_picture(&files::home().join("pasted")).map(|p| json!(p)),
        "probe" => video::probe(&path()).map(|p| json!(p)),
        "proxy" => video::proxy(&path()).map(|p| json!(p)),
        "film-start" => video::start(q),
        "film-end" => video::finish(&text("id"), true),
        "film-stop" => video::finish(&text("id"), false),
        "sound" => video::sound(q),
        "project-save" => files::write(&path(), q["project"].to_string().as_bytes()).map(none).map_err(|e| e.to_string()),
        "project-open" => std::fs::read(path()).map_err(|e| e.to_string()).and_then(|d| serde_json::from_slice(&d).map_err(|e| e.to_string())),
        "read-text" => {
            // Subtitles and colour tables that the person chose.
            let p = path();
            if !matches!(media::ending(&p).as_str(), "srt" | "vtt" | "cube") || p.metadata().map_err(|e| e.to_string())?.len() > 20 << 20 {
                return Err("not a text this app reads".into());
            }
            std::fs::read(p).map(|d| json!(String::from_utf8_lossy(&d).trim_start_matches('\u{feff}'))).map_err(|e| e.to_string())
        }
        "autosave" => {
            files::store("film.json", q);
            Ok(Value::Null)
        }
        "autosaved" => Ok(files::load("film.json")),
        "open-folder" => companions::give("explorer", &[path().join("x")]).or_else(|_| system::open(&text("path"))).map(none),
        "reveal" => companions::give("explorer", &[path()]).or_else(|_| system::reveal(&path())).map(none),
        "give" => companions::give(&text("to"), &paths(q)).map(none),
        "companions" => Ok(json!(companions::ready())),
        "cloudshare" => crate::cloudshare::call(q),
        "wallpaper" => {
            // The system reads the file again at each start, so it gets one that stays.
            let shown = PathBuf::from(media::view(&path())?);
            let kept = files::home().join(format!("wallpaper-{}.{}", files::modified(&shown.metadata().map_err(|e| e.to_string())?), media::ending(&shown)));
            std::fs::copy(&shown, &kept).map_err(|e| e.to_string())?;
            system::wallpaper(&kept).map(none)
        }
        "default" => system::become_default().map(|done| json!(done)),
        "open" => {
            let what = text("address");
            if !what.starts_with("https://") {
                return Err("only addresses".into());
            }
            system::open(&what).map(none)
        }
        "cache" => {
            if q["clear"] == json!(true) {
                let _ = std::fs::remove_dir_all(files::cache());
            }
            Ok(json!(files::cache_size()))
        }
        "update-look" => update::look(),
        "update-load" => update::load().map(|_| Value::Null),
        "update-stop" => {
            update::stop();
            Ok(Value::Null)
        }
        "update-install" => {
            let next = update::load().and_then(|p| update::install(&p))?;
            let ends = next.is_some();
            if let Some(next) = next {
                tell(Msg::End(Some(next)));
            }
            Ok(json!(ends))
        }
        "log" => {
            eprintln!("page: {}", text("text"));
            Ok(Value::Null)
        }
        // The window: these need the thread that owns it.
        "choose" => choose(q),
        "window" => {
            tell(match text("do").as_str() {
                "full" => Msg::Full(q["on"] == json!(true)),
                "title" => Msg::Title(text("title")),
                "print" => Msg::Print,
                "close" => Msg::End(None),
                _ => return Err("unknown".into()),
            });
            Ok(Value::Null)
        }
        _ => Err(format!("unknown: {name}")),
    }
}

fn system_language() -> String {
    #[cfg(windows)]
    if let Some(l) = system::registry(r"Control Panel\International", "LocaleName") {
        return l;
    }
    ["LC_ALL", "LC_MESSAGES", "LANG"].iter().filter_map(|v| std::env::var(v).ok()).find(|v| !v.is_empty()).unwrap_or_default()
}

/// A dialog of the system for files, a folder, or where to save.
fn choose(q: &Value) -> Result<Value, String> {
    let (answer, wait) = std::sync::mpsc::channel();
    tell(Msg::Choose(q.clone(), answer));
    wait.recv().map_err(|e| e.to_string())
}

/// Tells the page about files that another start of the app or the system gave.
pub fn give_to_page(paths: Vec<PathBuf>) {
    std::thread::spawn(move || server::say("given", &given(&paths)));
}
