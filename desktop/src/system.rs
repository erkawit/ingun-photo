//! What differs between Windows, macOS and Linux.

use std::{path::Path, process::Command};

#[cfg(not(windows))]
fn run(program: &str, args: &[&str]) -> Result<(), String> {
    let mut c = Command::new(program);
    c.args(args);
    quietly(&mut c);
    match c.status() {
        Ok(s) if s.success() => Ok(()),
        Ok(s) => Err(format!("{program} ended with {s}")),
        Err(e) => Err(format!("{program}: {e}")),
    }
}

/// Without a black window on Windows.
pub fn quietly(c: &mut Command) {
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(c, 0x0800_0000);
    let _ = c;
}

/// Shows a file in the file manager of the system.
pub fn reveal(path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        return Command::new("explorer.exe").raw_arg(format!("/select,\"{}\"", path.display())).spawn().map(drop).map_err(|e| e.to_string());
    }
    #[cfg(target_os = "macos")]
    return Command::new("/usr/bin/open").arg("-R").arg(path).spawn().map(drop).map_err(|e| e.to_string());
    #[cfg(target_os = "linux")]
    {
        let url = format!("file://{}", escape(&path.to_string_lossy()));
        let shown = run("dbus-send", &["--session", "--print-reply", "--reply-timeout=3000", "--dest=org.freedesktop.FileManager1", "/org/freedesktop/FileManager1", "org.freedesktop.FileManager1.ShowItems", &format!("array:string:{url}"), "string:"]);
        shown.or_else(|_| open(&path.parent().unwrap_or(path).to_string_lossy()))
    }
}

#[cfg(target_os = "linux")]
fn escape(path: &str) -> String {
    path.bytes().map(|b| if b.is_ascii_alphanumeric() || b"/-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// Opens an address, a folder or a file with whatever the system uses for it.
pub fn open(what: &str) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::{
            Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
            core::{HSTRING, w},
        };
        let done = unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(what), None, None, SW_SHOWNORMAL) };
        return if done.0 as usize > 32 { Ok(()) } else { Err(format!("Windows could not open {what}")) };
    }
    #[cfg(target_os = "macos")]
    return run("/usr/bin/open", &[what]);
    #[cfg(target_os = "linux")]
    return Command::new("xdg-open").arg(what).spawn().map(drop).map_err(|e| e.to_string());
}

pub fn wallpaper(path: &Path) -> Result<(), String> {
    let name = path.to_string_lossy();
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{SPI_SETDESKWALLPAPER, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE, SystemParametersInfoW};
        let mut wide: Vec<u16> = name.encode_utf16().chain([0]).collect();
        return unsafe { SystemParametersInfoW(SPI_SETDESKWALLPAPER, 0, Some(wide.as_mut_ptr().cast()), SPIF_UPDATEINIFILE | SPIF_SENDCHANGE) }.map_err(|e| e.to_string());
    }
    #[cfg(target_os = "macos")]
    return run("/usr/bin/osascript", &["-e", "on run argv", "-e", "tell application \"System Events\" to tell every desktop to set picture to (item 1 of argv)", "-e", "end run", &name]);
    #[cfg(target_os = "linux")]
    {
        let url = format!("file://{}", escape(&name));
        let desktop = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default().to_lowercase();
        if desktop.contains("kde") {
            return run("plasma-apply-wallpaperimage", &[&name]);
        }
        let schema = if desktop.contains("cinnamon") { "org.cinnamon.desktop.background" } else { "org.gnome.desktop.background" };
        let _ = run("gsettings", &["set", schema, "picture-uri-dark", &url]);
        run("gsettings", &["set", schema, "picture-uri", &url])
    }
}

/// Makes this the app that pictures and videos open with. Windows only lets the person do that, so there its own page
/// for it opens and the answer is false.
pub fn become_default() -> Result<bool, String> {
    #[cfg(windows)]
    {
        open("ms-settings:defaultapps?registeredAppUser=IngUn%20Photos")?;
        return Ok(false);
    }
    #[cfg(target_os = "macos")]
    {
        use core_foundation::{
            base::TCFType,
            string::{CFString, CFStringRef},
        };
        #[link(name = "CoreServices", kind = "framework")]
        unsafe extern "C" {
            fn LSSetDefaultRoleHandlerForContentType(kind: CFStringRef, role: u32, app: CFStringRef) -> i32;
        }
        let app = CFString::new("com.ingun.photos");
        let kinds = [
            "public.jpeg", "public.png", "com.compuserve.gif", "org.webmproject.webp", "com.microsoft.bmp", "public.heic", "public.heif", "public.avif", "public.tiff", "com.adobe.raw-image", "com.canon.cr2-raw-image", "com.nikon.raw-image", "com.sony.arw-raw-image",
            "public.mpeg-4", "com.apple.quicktime-movie", "com.apple.m4v-video", "public.avi", "public.3gpp",
        ];
        let done = kinds.iter().filter(|k| unsafe { LSSetDefaultRoleHandlerForContentType(CFString::new(k).as_concrete_TypeRef(), u32::MAX, app.as_concrete_TypeRef()) } == 0).count();
        return if done > 0 { Ok(true) } else { Err("macOS did not allow it".into()) };
    }
    #[cfg(target_os = "linux")]
    {
        let mut args = vec!["default", "com.ingun.photos.desktop"];
        args.extend([
            "image/jpeg", "image/png", "image/gif", "image/webp", "image/bmp", "image/heic", "image/heif", "image/avif", "image/tiff", "image/x-adobe-dng", "image/x-canon-cr2", "image/x-nikon-nef", "image/x-sony-arw",
            "video/mp4", "video/quicktime", "video/x-matroska", "video/webm", "video/x-msvideo", "video/3gpp",
        ]);
        run("xdg-mime", &args).map(|()| true)
    }
}

/// The text of a value, for this person or else for the whole computer.
#[cfg(windows)]
pub fn registry(key: &str, name: &str) -> Option<String> {
    use windows::{
        Win32::System::Registry::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RegGetValueW},
        core::HSTRING,
    };
    [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE].into_iter().find_map(|root| {
        let mut text = [0_u16; 1024];
        let mut size = size_of_val(&text) as u32;
        // SAFETY: size is the length of the buffer in bytes. The text always comes with a zero at the end.
        let read = unsafe { RegGetValueW(root, &HSTRING::from(key), &HSTRING::from(name), RRF_RT_REG_SZ, None, Some(text.as_mut_ptr().cast()), Some(&mut size)) };
        read.ok().ok()?;
        String::from_utf16(&text[..text.iter().position(|c| *c == 0)?]).ok()
    })
}

pub fn curl() -> std::path::PathBuf {
    // The one of the system, not one that lies in the folder the app was started from.
    if cfg!(windows) { std::path::PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into())).join(r"System32\curl.exe") } else { "curl".into() }
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_installer_offers_what_the_app_can_open() {
        let setup = include_str!("../package/windows.iss");
        let ends: Vec<&str> = setup.split("Rest = \"").skip(1).flat_map(|l| l.split('"').next().unwrap_or_default().split(' ')).filter(|e| !e.is_empty()).collect();
        assert!(ends.len() > 20);
        for end in ends {
            assert!(crate::media::kind(format!("a.{end}").as_ref()).is_some(), "{end}");
        }
    }
}
