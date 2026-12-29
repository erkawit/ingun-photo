#!/bin/sh
# Makes the packages for Linux: package/linux.sh PROGRAM ENGINE ARCH FOLDER
# ARCH is x64 or arm64. Needs dpkg-deb and rpmbuild.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
version=$(sed -n 's/^version = "\(.*\)"/\1/p' "$here/../Cargo.toml" | head -1)
program=$1
engine=$2
arch=$3
mkdir -p "$4"
out=$(cd "$4" && pwd)
name=IngUn-Photos-Linux-$arch
case $arch in
  x64) deb=amd64 rpm=x86_64 ;;
  arm64) deb=arm64 rpm=aarch64 ;;
  *) echo "unknown processor $arch"; exit 1 ;;
esac
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
about="Looks after, edits and cuts photos and videos, on this computer and without an account."

# ---- What both packages put in place ----
tree=$work/tree
lib=$tree/usr/lib/ingun-photos
mkdir -p "$tree/usr/bin"
install -Dm755 "$program" "$lib/ingun-photos"
install -Dm755 "$engine" "$lib/ffmpeg"
ln -s ../lib/ingun-photos/ingun-photos "$tree/usr/bin/ingun-photos"
install -Dm644 "$here/linux/com.ingun.photos.desktop" "$tree/usr/share/applications/com.ingun.photos.desktop"
install -Dm644 "$here/linux/com.ingun.photos.xml" "$tree/usr/share/mime/packages/com.ingun.photos.xml"
install -Dm644 "$here/../assets/icon-256.png" "$tree/usr/share/icons/hicolor/256x256/apps/com.ingun.photos.png"
install -Dm644 "$here/../ui/licenses.txt" "$tree/usr/share/doc/ingun-photos/copyright"

# ---- Debian, Ubuntu, Mint ----
# The app reads this to know which package its next version is.
echo deb > "$lib/package"
cp -a "$tree" "$work/deb"
mkdir "$work/deb/DEBIAN"
cat > "$work/deb/DEBIAN/control" <<END
Package: ingun-photos
Version: $version
Architecture: $deb
Maintainer: erkawit <erkawit@users.noreply.github.com>
Homepage: https://github.com/erkawit/ingun-photo
Section: graphics
Priority: optional
Installed-Size: $(du -sk "$tree/usr" | cut -f1)
Depends: libc6 (>= 2.35), libgtk-3-0t64 | libgtk-3-0, libwebkit2gtk-4.1-0, curl, xdg-utils
Recommends: gstreamer1.0-plugins-good, gstreamer1.0-libav, pkexec | policykit-1
Description: IngUn Photos
 $about
END
dpkg-deb --root-owner-group -Zxz --build "$work/deb" "$out/$name.deb"

# ---- Fedora, openSUSE ----
echo rpm > "$lib/package"
cat > "$work/app.spec" <<END
Name: ingun-photos
Version: $version
Release: 1
Summary: IngUn Photos
License: Proprietary
URL: https://github.com/erkawit/ingun-photo
# The libraries are found by themselves, by the names that all distributions share.
Requires: curl, xdg-utils
Recommends: gstreamer1-plugins-good, gstreamer1-plugin-libav
%global debug_package %{nil}
%global __os_install_post %{nil}
%description
$about
%install
mkdir -p %{buildroot}
cp -a $tree/. %{buildroot}/
%files
%defattr(-,root,root)
/usr/bin/ingun-photos
/usr/lib/ingun-photos
/usr/share/applications/com.ingun.photos.desktop
/usr/share/mime/packages/com.ingun.photos.xml
/usr/share/icons/hicolor/256x256/apps/com.ingun.photos.png
/usr/share/doc/ingun-photos
END
rpmbuild -bb --quiet --target "$rpm-linux" --define "_topdir $work/rpm" --define "_build_id_links none" --define "_binary_payload w19.zstdio" "$work/app.spec"
cp "$work"/rpm/RPMS/*/*.rpm "$out/$name.rpm"

# ---- Arch and all others ----
folder=$work/ingun-photos
mkdir "$folder"
install -m755 "$program" "$folder/ingun-photos"
install -m755 "$engine" "$folder/ffmpeg"
install -m755 "$here/linux/install.sh" "$folder/"
install -m644 "$here/linux/com.ingun.photos.desktop" "$here/linux/com.ingun.photos.xml" "$here/../ui/licenses.txt" "$folder/"
install -m644 "$here/../assets/icon-256.png" "$folder/com.ingun.photos.png"
tar -C "$work" --owner=0 --group=0 -czf "$out/$name.tar.gz" ingun-photos
ls -l "$out"
