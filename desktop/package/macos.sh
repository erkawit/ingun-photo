#!/bin/sh
# Makes the app bundle: package/macos.sh PROGRAM ENGINE FOLDER
set -eu
here=$(cd "$(dirname "$0")" && pwd)
version=$(sed -n 's/^version = "\(.*\)"/\1/p' "$here/../Cargo.toml" | head -1)
app="$3/IngUn Photos.app"
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "$1" "$app/Contents/MacOS/ingun-photos"
cp "$2" "$app/Contents/MacOS/ffmpeg"
chmod 755 "$app/Contents/MacOS/"*
cp "$here/../assets/icon.icns" "$here/../ui/licenses.txt" "$app/Contents/Resources/"
sed "s/VERSION/$version/" "$here/Info.plist" > "$app/Contents/Info.plist"
plutil -lint "$app/Contents/Info.plist"
# Without a developer certificate the signature only shows that nothing was changed.
codesign --force --sign - --identifier com.ingun.photos.ffmpeg "$app/Contents/MacOS/ffmpeg"
codesign --force --sign - "$app"
