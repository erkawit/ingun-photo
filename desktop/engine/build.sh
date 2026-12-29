#!/bin/sh
# Builds the video engine: a small ffmpeg that the app runs as a program of its own.
#   engine/build.sh linux|windows|macos FOLDER
# windows is built on Linux with MinGW-w64. macos makes one program for both kinds of Mac.
# Needs git, make, nasm, meson, ninja and a C compiler. The result is FOLDER/ffmpeg (or ffmpeg.exe).
set -eu
here=$(cd "$(dirname "$0")" && pwd)
system=$1
mkdir -p "$2"
out=$(cd "$2" && pwd)
work=${ENGINE_WORK:-$(mktemp -d)}
jobs=$(getconf _NPROCESSORS_ONLN)

# name, address, commit
fetch() {
  [ -d "$work/src/$1" ] && return
  git init -q "$work/src/$1"
  git -C "$work/src/$1" fetch -q --depth 1 "$2" "$3"
  git -C "$work/src/$1" checkout -q FETCH_HEAD
}

fetch zlib https://github.com/madler/zlib 51b7f2abdade71cd9bb0e7a373ef2610ec6f9daf       # 1.3.1
fetch x264 https://github.com/mirror/x264 31e19f92f00c7003fa115047ce50978bc98c3a0d       # stable
fetch dav1d https://github.com/videolan/dav1d 6c7bee685677fd997a431302be4fea8ea4017606   # 1.5.5
fetch ffmpeg https://github.com/FFmpeg/FFmpeg 74e4393595cf2b5857f0da925c4e0dd74ea306e5   # 9.1

# arch: x86_64 or aarch64
build() {
  arch=$1
  b=$work/$system-$arch
  p=$b/prefix
  mkdir -p "$p" "$b/zlib" "$b/x264" "$b/ffmpeg"
  cflags="-O2" ldflags="" cross="" host="" ff="" meson=""
  case $system in
    windows)
      cross=x86_64-w64-mingw32-
      host=x86_64-w64-mingw32
      ff="--target-os=mingw32 --enable-cross-compile --enable-mediafoundation"
      ldflags="-static"
      meson="--cross-file $here/mingw.txt" ;;
    macos)
      a=$arch; [ "$a" = aarch64 ] && a=arm64
      export MACOSX_DEPLOYMENT_TARGET=12.0
      cflags="-O2 -arch $a" ldflags="-arch $a"
      host=$arch-apple-darwin
      ff="--enable-cross-compile --target-os=darwin --enable-videotoolbox --cc=clang"
      printf "[binaries]\nc = 'clang'\nar = 'ar'\nstrip = 'strip'\nnasm = 'nasm'\n[built-in options]\nc_args = ['-arch', '%s']\nc_link_args = ['-arch', '%s']\n[host_machine]\nsystem = 'darwin'\ncpu_family = '%s'\ncpu = '%s'\nendian = 'little'\n" "$a" "$a" "$arch" "$arch" > "$b/meson.txt"
      meson="--cross-file $b/meson.txt" ;;
  esac
  cc=${cross}gcc; [ "$system" = macos ] && cc=clang
  (cd "$work/src/zlib" && git clean -qfdx && CC=$cc AR=${cross}ar RANLIB=${cross}ranlib CFLAGS="$cflags" CHOST=$host ./configure --static >/dev/null && make -j"$jobs" libz.a >/dev/null)
  mkdir -p "$p/lib/pkgconfig" "$p/include"
  cp "$work/src/zlib/libz.a" "$p/lib/"; cp "$work/src/zlib/zlib.h" "$work/src/zlib/zconf.h" "$p/include/"
  (cd "$b/x264" && "$work/src/x264/configure" --prefix="$p" --enable-static --disable-cli --enable-pic --bit-depth=8 \
    ${host:+--host=$host} ${cross:+--cross-prefix=$cross} --extra-cflags="$cflags" --extra-ldflags="$ldflags" >/dev/null && make -j"$jobs" >/dev/null && make install >/dev/null)
  # shellcheck disable=SC2086
  meson setup "$b/dav1d" "$work/src/dav1d" --prefix "$p" --libdir lib --buildtype release --default-library static -Denable_tools=false -Denable_tests=false $meson >/dev/null
  ninja -C "$b/dav1d" install >/dev/null
  # Everything FFmpeg reads by itself, and only what the app writes. No network and no devices.
  # shellcheck disable=SC2086
  (cd "$b/ffmpeg" && PKG_CONFIG_LIBDIR="$p/lib/pkgconfig" "$work/src/ffmpeg/configure" --prefix="$p" --arch="$arch" ${cross:+--cross-prefix=$cross} $ff \
    --pkg-config=pkg-config --pkg-config-flags=--static --extra-cflags="$cflags -I$p/include" --extra-ldflags="$ldflags -L$p/lib" \
    --enable-gpl --enable-static --disable-shared --disable-debug --disable-doc --disable-network --disable-autodetect --enable-small \
    --disable-ffplay --disable-ffprobe --disable-devices --enable-indev=lavfi --enable-zlib --enable-libx264 --enable-libdav1d \
    --disable-encoders --enable-encoder=libx264,aac,flac,pcm_s16le,mjpeg,png,gif,rawvideo,opus,h264_mf,h264_videotoolbox,hevc_videotoolbox,hevc_mf \
    --disable-muxers --enable-muxer=mp4,mov,matroska,webm,gif,adts,ipod,flac,wav,image2,image2pipe,rawvideo,null,pcm_s16le,mjpeg \
    --disable-protocols --enable-protocol=file,pipe >"$b/configure.log" 2>&1 || { tail -30 "$b/configure.log" "$b/ffmpeg/ffbuild/config.log"; exit 1; }
    make -j"$jobs" >"$b/make.log" 2>&1 || { tail -40 "$b/make.log"; exit 1; })
}

case $system in
  linux) build "$(uname -m)"; cp "$b/ffmpeg/ffmpeg" "$out/ffmpeg"; strip "$out/ffmpeg" ;;
  windows) build x86_64; cp "$b/ffmpeg/ffmpeg.exe" "$out/ffmpeg.exe"; x86_64-w64-mingw32-strip "$out/ffmpeg.exe" ;;
  macos)
    build x86_64; one=$b
    build aarch64
    lipo -create "$one/ffmpeg/ffmpeg" "$b/ffmpeg/ffmpeg" -output "$out/ffmpeg"
    strip "$out/ffmpeg" ;;
  *) echo "linux, windows or macos"; exit 1 ;;
esac
ls -l "$out"
