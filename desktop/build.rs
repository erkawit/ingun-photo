use std::{env, fs, path::Path};

fn main() {
    println!("cargo:rerun-if-changed=assets\ncargo:rerun-if-changed=ui");
    let out = env::var("OUT_DIR").unwrap();
    let out = Path::new(&out);
    // The icon is stored raw so that starting needs no decoder.
    let icon = image::open("assets/icon-256.png").expect("icon").resize_exact(64, 64, image::imageops::FilterType::Lanczos3);
    fs::write(out.join("icon-64.rgba"), icon.to_rgba8().as_raw()).expect("writing the icon");
    // Everything in ui/ becomes part of the program.
    let mut list = String::from("&[\n");
    let mut folders = vec![fs::canonicalize("ui").expect("ui")];
    let root = folders[0].clone();
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder).unwrap().flatten() {
            let path = entry.path();
            if path.is_dir() {
                folders.push(path);
            } else {
                let name = path.strip_prefix(&root).unwrap().to_string_lossy().replace('\\', "/");
                list += &format!("({name:?}, include_bytes!({:?})),\n", path.to_string_lossy());
            }
        }
    }
    fs::write(out.join("ui.rs"), list + "]").unwrap();
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") && cfg!(windows) {
        let mut res = winresource::WindowsResource::new();
        res.set_icon("assets/icon.ico");
        res.set("ProductName", "IngUn Photos");
        res.set("FileDescription", "IngUn Photos");
        res.set_manifest_file("app.manifest");
        res.compile().expect("embedding Windows resources");
    }
}
