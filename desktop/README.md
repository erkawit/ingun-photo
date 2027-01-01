# IngUn Photos for Windows, macOS and Linux

A library, a photo editor and a video editor in one light app. Everything happens on the computer, without an account.

| | Windows | macOS | Linux |
|---|---|---|---|
| Needs | Windows 10 1809 or 11, 64-bit, with WebView2 | macOS 12, Intel or Apple | glibc 2.35, WebKitGTK 4.1 (Ubuntu 22.04, Debian 12, Fedora 38 or newer), x64 or arm64 |
| Files | `IngUn-Photos-Setup-x64.exe`, `IngUn-Photos-Portable-x64.zip` | `IngUn-Photos-macOS-universal.dmg` | `IngUn-Photos-Linux-{x64,arm64}.{deb,rpm,tar.gz}` |

## How it is made

- `src/` is the program, in Rust. It opens one window with the web engine of the system (wry), and serves the page and the files to it from 127.0.0.1 under a secret address.
- `ui/` is the page, in plain JavaScript modules without a build step. It becomes part of the program. `gl.js` draws photos and films with the graphics card, and the same code makes the preview and the exported file.
- `engine/build.sh` builds the small ffmpeg that comes with the app. It is a separate program under the GPL.
- `src/cloudshare/` is CloudShare: it sends photos and videos to devices nearby and takes in theirs, over an encrypted link to the certificate each device announces. It speaks the same language as CloudShare in IngUn Explorer, over a network both devices are on. `cargo test --features testing interop -- --ignored` tries it against a running IngUn Explorer.
- Edits do not touch the original: it is kept in the app's own folder together with the steps, and can be brought back.

## Working on it

```sh
engine/build.sh linux engine/out            # once; or put any ffmpeg on the PATH
cargo run                                   # Linux needs libgtk-3-dev and libwebkit2gtk-4.1-dev
cargo test --features testing
node tests/texts.mjs                        # every text in all 12 languages
cargo build --features testing && INGUN_ENGINE=engine/out/ffmpeg node tests/ui.mjs     # as a person uses it; needs Playwright
```

`package/` makes the installers, and `.github/workflows/desktop.yml` builds, installs and tries them on all three systems.

After changes to libraries, fonts or the engine run `tools/licenses.py`; after using a new icon name run `tools/icons.py`. `tools/screenshots.mjs` takes the pictures in `screenshots/`, which are named `VIEW-LOOK-LANGUAGE.jpg`.

## Texts and the name

Texts are in `ui/js/text.js` (English and Thai) and `ui/lang/`. The name of the app, "IngUn Photos", is in `src/main.rs` (`NAME`), `build.rs`, `ui/index.html`, the sidebar in `ui/js/app.js`, `package/` and, as the folder of the settings, in `src/files.rs`. `grep -rn "IngUn Photos" desktop` shows every place.

## A new version

1. Raise `version` in `Cargo.toml` and in `package/release.json`, and describe there what is new, in Thai and English.
2. Publish a release on GitHub with the tag `v<version>` as the latest one. The workflow builds the files and attaches them.

If a test fails for a reason of its own, correct the test on `main`. Then run the `Desktop` workflow there by hand and give it the tag: it builds the same app and attaches the files. It refuses if the app itself has changed since the tag.
3. Its last file, `update-desktop.json`, tells the installed apps about it. They check the size and SHA-256 of what they fetch.

The installers are not signed with a certificate, so Windows SmartScreen and macOS Gatekeeper ask once before the first start.

## How other apps can work with it

- `ingun-photos FILE...` (Windows: `IngUnPhotos.exe`) opens pictures and videos, in the running window if there is one. One file is shown together with the others in its folder.
- To find it: on Windows `InstallLocation` in `Software\Microsoft\Windows\CurrentVersion\Uninstall\IngUn Photos_is1` (HKCU, then HKLM), on macOS the bundle `com.ingun.photos`, on Linux `/usr/bin/ingun-photos` or `~/.local/bin/ingun-photos`.
- It gives files to IngUn Compress (`--compress`), IngUn Antivirus (`--scan`), IngUn Media and IngUn Explorer when they are installed.
