//! IngUn Photos: looks after, shows and edits pictures and videos.
//!
//! The window is one page in the web engine of the system (`ui/`), which draws with the graphics card. This program
//! reads and writes files for it (`server.rs`, `api.rs`), and an ffmpeg beside it unpacks and packs videos.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod api;
mod cloudshare;
mod companions;
mod files;
mod library;
mod media;
mod server;
mod single;
mod system;
mod update;
mod video;

use serde_json::{Value, json};
use std::{
    path::PathBuf,
    process::Command,
    sync::{Mutex, OnceLock, PoisonError, mpsc},
};
use tao::{
    dpi::{LogicalSize, PhysicalPosition, PhysicalSize},
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy},
    window::{Fullscreen, Icon, Theme, WindowBuilder},
};
use wry::{DragDropEvent, WebContext, WebViewBuilder};

pub const NAME: &str = "IngUn Photos";

pub enum Msg {
    Full(bool),
    Title(String),
    Print,
    /// Files from another start of the app.
    Given(Vec<PathBuf>),
    Choose(Value, mpsc::Sender<Value>),
    /// The page is ready to be seen.
    Ready,
    End(Option<Command>),
}

fn proxy() -> &'static OnceLock<Mutex<EventLoopProxy<Msg>>> {
    static ONE: OnceLock<Mutex<EventLoopProxy<Msg>>> = OnceLock::new();
    &ONE
}

/// Tells the window something. Without one, as in tests, nothing happens.
pub fn tell(msg: Msg) {
    if let Some(p) = proxy().get() {
        let _ = p.lock().unwrap_or_else(PoisonError::into_inner).send_event(msg);
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let has = |a: &str| args.iter().any(|b| b == a);
    if has("--version") {
        println!("{NAME} {}", update::VERSION);
        return;
    }
    if has("--check") {
        // For the tests of the packages: is everything there?
        let Some(engine) = video::version() else {
            eprintln!("the video engine is missing");
            std::process::exit(1);
        };
        println!("{NAME} {}\n{engine}", update::VERSION);
        return;
    }
    let paths: Vec<PathBuf> = args.iter().filter(|a| !a.starts_with("--")).filter_map(|a| std::path::absolute(a).ok()).filter(|p| p.exists()).collect();
    if cfg!(feature = "testing") && has("--serve") {
        *api::WISH.lock().unwrap_or_else(PoisonError::into_inner) = paths;
        println!("{}", server::home());
        // Ends with the test that started it.
        let _ = std::io::copy(&mut std::io::stdin(), &mut std::io::sink());
        video::stop_all();
        return;
    }
    if !single::claim(&files::home(), &paths, |p| tell(Msg::Given(p))) {
        return;
    }
    *api::WISH.lock().unwrap_or_else(PoisonError::into_inner) = paths;
    std::thread::spawn(|| files::tidy(2 << 30));
    cloudshare::resume();
    window();
}

fn window() {
    let mut builder = EventLoopBuilder::<Msg>::with_user_event();
    #[cfg(target_os = "linux")]
    {
        // Names the window for the desktop, so that it gets the icon of the app. Other starts are kept apart in single.rs.
        use tao::platform::unix::EventLoopBuilderExtUnix;
        builder.with_app_id("com.ingun.photos");
    }
    let event_loop = builder.build();
    let _ = proxy().set(Mutex::new(event_loop.create_proxy()));
    let place: Value = files::load("window.json");
    let icon = Icon::from_rgba(include_bytes!(concat!(env!("OUT_DIR"), "/icon-64.rgba")).to_vec(), 64, 64).ok();
    let mut builder = WindowBuilder::new().with_title(NAME).with_window_icon(icon).with_min_inner_size(LogicalSize::new(760.0, 520.0)).with_inner_size(LogicalSize::new(1240.0, 800.0)).with_visible(false);
    if let (Some(w), Some(h)) = (place["w"].as_u64(), place["h"].as_u64()) {
        builder = builder.with_inner_size(PhysicalSize::new(w as u32, h as u32));
        // Only where a screen still is.
        if let (Some(x), Some(y)) = (place["x"].as_i64(), place["y"].as_i64())
            && event_loop.available_monitors().any(|m| {
                let (at, size) = (m.position(), m.size());
                x + 80 >= i64::from(at.x) && x + 80 < i64::from(at.x) + i64::from(size.width) && y + 10 >= i64::from(at.y) && y + 60 < i64::from(at.y) + i64::from(size.height)
            })
        {
            builder = builder.with_position(PhysicalPosition::new(x as i32, y as i32));
        }
    }
    let window = builder.with_maximized(place["max"] == json!(true)).build(&event_loop).expect("a window");
    let dark = match files::load::<Value>("settings.json")["theme"].as_str() {
        Some("dark") => true,
        Some("light") => false,
        _ => window.theme() == Theme::Dark,
    };
    let mut context = WebContext::new(Some(files::home().join("web")));
    let home = server::home();
    let inside = home.clone();
    let view = WebViewBuilder::new_with_web_context(&mut context)
        .with_url(&home)
        .with_background_color(if dark { (10, 17, 48, 255) } else { (241, 245, 254, 255) })
        // Nothing but the own page is ever shown here.
        .with_navigation_handler(move |url| url.starts_with(&inside) || url.starts_with("about:"))
        .with_new_window_req_handler(|_, _| wry::NewWindowResponse::Deny)
        .with_autoplay(true)
        .with_devtools(cfg!(debug_assertions))
        .with_ipc_handler(|r| {
            if r.body() == "ready" {
                tell(Msg::Ready);
            }
        })
        .with_drag_drop_handler(|e| {
            match e {
                DragDropEvent::Enter { .. } => server::say("drag", &json!(true)),
                DragDropEvent::Leave => server::say("drag", &json!(false)),
                DragDropEvent::Drop { paths, .. } => {
                    server::say("drag", &json!(false));
                    server::say("dropped", &json!(paths));
                }
                _ => {}
            }
            true
        });
    #[cfg(not(target_os = "linux"))]
    let view = match view.build(&window) {
        Ok(view) => view,
        Err(e) => {
            no_engine(&e.to_string());
            return;
        }
    };
    #[cfg(target_os = "linux")]
    let view = {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        view.build_gtk(window.default_vbox().expect("a box for the page")).expect("the web engine of the system")
    };
    // Should the page not come, the window must still be seen.
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_secs(3));
        tell(Msg::Ready);
    });
    let mut shown = false;
    event_loop.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        let mut end = |next: Option<Command>| {
            let max = window.is_maximized();
            let mut place: Value = files::load("window.json");
            if !place.is_object() {
                place = json!({});
            }
            place["max"] = json!(max);
            if !max && window.fullscreen().is_none() && !window.is_minimized() {
                let size = window.inner_size();
                (place["w"], place["h"]) = (json!(size.width), json!(size.height));
                if let Ok(at) = window.outer_position() {
                    (place["x"], place["y"]) = (json!(at.x), json!(at.y));
                }
            }
            files::store("window.json", &place);
            window.set_visible(false);
            video::stop_all();
            if let Some(mut next) = next {
                let _ = next.spawn();
            }
            *flow = ControlFlow::Exit;
        };
        match event {
            Event::UserEvent(msg) => match msg {
                Msg::Full(on) => window.set_fullscreen(on.then_some(Fullscreen::Borderless(None))),
                Msg::Title(t) => window.set_title(&if t.is_empty() { NAME.to_owned() } else { format!("{t} - {NAME}") }),
                Msg::Print => drop(view.print()),
                Msg::Given(paths) => {
                    window.set_minimized(false);
                    window.set_focus();
                    if !paths.is_empty() {
                        api::give_to_page(paths);
                    }
                }
                Msg::Choose(q, answer) => choose(&window, &q, answer),
                Msg::Ready => {
                    if !shown {
                        shown = true;
                        window.set_visible(true);
                        window.set_focus();
                    }
                }
                Msg::End(next) => end(next),
            },
            // macOS gives files this way, also right after the start.
            Event::Opened { urls } => {
                let paths: Vec<PathBuf> = urls.iter().filter_map(|u| u.to_file_path().ok()).collect();
                *api::WISH.lock().unwrap_or_else(PoisonError::into_inner) = paths.clone();
                api::give_to_page(paths);
            }
            // The page asks first when there is unsaved work, and then ends the app itself.
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                if shown && view.evaluate_script("window.closing ? window.closing() : window.ipc.postMessage('ready')").is_ok() {
                    return;
                }
                end(None);
            }
            Event::WindowEvent { event: WindowEvent::Focused(true), .. } => server::say("focus", &Value::Null),
            _ => {}
        }
    });
}

/// Some copies of Windows 10 come without the web engine that this app and many others show their windows with.
#[cfg(not(target_os = "linux"))]
fn no_engine(why: &str) {
    if cfg!(windows) {
        rfd::MessageDialog::new()
            .set_title(NAME)
            .set_description("Microsoft Edge WebView2 is missing. Its page opens now. Choose \"Evergreen Bootstrapper\", install it and start IngUn Photos again.\n\nเครื่องนี้ยังไม่มี Microsoft Edge WebView2 หน้าดาวน์โหลดจะเปิดขึ้น เลือก \"Evergreen Bootstrapper\" ติดตั้งแล้วเปิด IngUn Photos อีกครั้ง")
            .show();
        let _ = system::open("https://developer.microsoft.com/microsoft-edge/webview2/#download");
    } else {
        rfd::MessageDialog::new().set_title(NAME).set_description(why).show();
    }
}

fn choose(window: &tao::window::Window, q: &Value, answer: mpsc::Sender<Value>) {
    let text = |key: &str| q[key].as_str().unwrap_or_default().to_owned();
    let mut dialog = rfd::AsyncFileDialog::new().set_parent(window);
    if !text("title").is_empty() {
        dialog = dialog.set_title(text("title"));
    }
    if !text("folder").is_empty() {
        dialog = dialog.set_directory(text("folder"));
    }
    if !text("name").is_empty() {
        dialog = dialog.set_file_name(text("name"));
    }
    for f in q["filters"].as_array().into_iter().flatten() {
        let ends: Vec<&str> = f["ends"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
        dialog = dialog.add_filter(f["name"].as_str().unwrap_or_default(), &ends);
    }
    let kind = text("kind");
    // The dialog is made on this thread, as macOS wants it, and waited for on another one.
    let path = |f: rfd::FileHandle| json!(f.path());
    match kind.as_str() {
        "files" => {
            let d = dialog.pick_files();
            std::thread::spawn(move || answer.send(json!(wait(d).unwrap_or_default().into_iter().map(path).collect::<Vec<_>>())));
        }
        "folder" => {
            let d = dialog.pick_folder();
            std::thread::spawn(move || answer.send(wait(d).map_or(Value::Null, path)));
        }
        _ => {
            let d = dialog.save_file();
            std::thread::spawn(move || answer.send(wait(d).map_or(Value::Null, path)));
        }
    }
}

/// Waits for one answer without a library for that.
fn wait<T>(work: impl Future<Output = T>) -> T {
    struct Wake(std::thread::Thread);
    impl std::task::Wake for Wake {
        fn wake(self: std::sync::Arc<Self>) {
            self.0.unpark();
        }
    }
    let waker = std::sync::Arc::new(Wake(std::thread::current())).into();
    let mut work = std::pin::pin!(work);
    loop {
        if let std::task::Poll::Ready(done) = work.as_mut().poll(&mut std::task::Context::from_waker(&waker)) {
            return done;
        }
        std::thread::park();
    }
}
