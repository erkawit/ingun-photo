#!/bin/sh
# Installs IngUn Photos for this person, without the administrator: ./install.sh
# Removes it again: ./install.sh --remove
set -eu
here=$(cd "$(dirname "$0")" && pwd)
data=${XDG_DATA_HOME:-$HOME/.local/share}
app=$HOME/.local/lib/ingun-photos
bin=$HOME/.local/bin
refresh() {
  update-desktop-database "$data/applications" 2>/dev/null || true
  update-mime-database "$data/mime" 2>/dev/null || true
}
if [ "${1:-}" = --remove ]; then
  rm -f "$app/ingun-photos" "$app/ffmpeg" "$app/licenses.txt" "$bin/ingun-photos" "$data/applications/com.ingun.photos.desktop" \
    "$data/icons/hicolor/256x256/apps/com.ingun.photos.png" "$data/mime/packages/com.ingun.photos.xml"
  rmdir "$app" 2>/dev/null || true
  refresh
  echo "IngUn Photos is removed. Settings, albums and the originals of edited pictures stay in $data/IngUn Photos."
  exit 0
fi
missing=$(ldd "$here/ingun-photos" | sed -n 's/^[[:space:]]*\(.*\) => not found/\1/p')
if [ -n "$missing" ]; then
  echo "These libraries are missing: $missing"
  echo "Install GTK 3 and WebKitGTK 4.1 first. On Arch: sudo pacman -S gtk3 webkit2gtk-4.1 gst-plugins-good gst-libav"
  exit 1
fi
mkdir -p "$app" "$bin" "$data/applications" "$data/icons/hicolor/256x256/apps" "$data/mime/packages"
# A new file each time, so that a running copy keeps the old one.
for part in ingun-photos ffmpeg; do
  install -m 755 "$here/$part" "$app/$part.new"
  mv "$app/$part.new" "$app/$part"
done
install -m 644 "$here/licenses.txt" "$app/licenses.txt"
ln -sf "$app/ingun-photos" "$bin/ingun-photos"
# With the whole path, because not every desktop looks into ~/.local/bin.
sed "s|^Exec=ingun-photos|Exec=\"$app/ingun-photos\"|" "$here/com.ingun.photos.desktop" > "$data/applications/com.ingun.photos.desktop"
install -m 644 "$here/com.ingun.photos.png" "$data/icons/hicolor/256x256/apps/com.ingun.photos.png"
install -m 644 "$here/com.ingun.photos.xml" "$data/mime/packages/com.ingun.photos.xml"
refresh
echo "IngUn Photos is installed. Start it from the menu of the desktop or with $bin/ingun-photos"
