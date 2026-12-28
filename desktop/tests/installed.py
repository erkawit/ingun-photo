#!/usr/bin/env python3
"""Installs the real app, opens pictures with it as a person would, installs it over itself as an update does, and removes it.

    python desktop/tests/installed.py SETUP_FILE SHOTS

SETUP_FILE is the setup program, the disk image or the .deb. Only for computers that may be changed, such as those of
GitHub Actions. On Linux it needs a screen (xvfb-run) and ImageMagick.
"""
import os
import pathlib
import subprocess
import sys
import time

setup, shots = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2]).resolve()
shots.mkdir(exist_ok=True)
windows, mac = sys.platform == "win32", sys.platform == "darwin"
if windows:
    program = pathlib.Path(os.environ["LOCALAPPDATA"], "Programs/IngUn Photos/IngUnPhotos.exe")
    home = pathlib.Path(os.environ["LOCALAPPDATA"], "IngUn Photos")
elif mac:
    program = pathlib.Path("/Applications/IngUn Photos.app/Contents/MacOS/ingun-photos")
    home = pathlib.Path.home() / "Library/Application Support/IngUn Photos"
else:
    program = pathlib.Path("/usr/bin/ingun-photos")
    home = pathlib.Path.home() / ".local/share/IngUn Photos"


def out(*command):
    return subprocess.run([str(c) for c in command], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120).stdout.strip()


def powershell(command):
    return out("powershell", "-NoProfile", "-Command", command)


def running():
    """The number and memory of every copy that runs."""
    if windows:
        return powershell("Get-Process IngUnPhotos -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Id) $([math]::Round($_.PrivateMemorySize64/1MB)) MB\" }").splitlines()
    return [line for line in out("ps", "-axo", "pid=,rss=,comm=").splitlines() if line.rstrip().endswith("ingun-photos")]


def shot(name):
    # On macOS a program may only see the windows of others with the consent of a person, so there this can stay empty.
    path = str(shots / name)
    if windows:
        powershell(f"Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [System.Windows.Forms.SystemInformation]::VirtualScreen; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $i.Save('{path}')")
    elif mac:
        subprocess.run(["screencapture", "-x", path], timeout=30)
    else:
        subprocess.run(["import", "-window", "root", path], timeout=30)


def until(what, test, seconds=60):
    end = time.time() + seconds
    while time.time() < end:
        if result := test():
            print("ok:", what, flush=True)
            return result
        time.sleep(0.5)
    shot("failed.png")
    raise SystemExit(f"FAILED: {what}")


def install(*more):
    if windows:
        subprocess.run([str(setup), "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", f"/LOG={shots / 'setup.log'}", *more], check=True, timeout=240)
    elif mac:
        subprocess.run(["hdiutil", "attach", "-nobrowse", "-mountpoint", "/tmp/ingun-photos", str(setup)], check=True, capture_output=True)
        subprocess.run(["ditto", "/tmp/ingun-photos/IngUn Photos.app", "/Applications/IngUn Photos.app"], check=True)
        subprocess.run(["hdiutil", "detach", "/tmp/ingun-photos"], capture_output=True)
        subprocess.run(["codesign", "--verify", "--strict", "--deep", "/Applications/IngUn Photos.app"], check=True)
    else:
        subprocess.run(["sudo", "apt-get", "install", "-qy", "--reinstall", str(setup)], check=True, stdout=subprocess.DEVNULL)


def bars(name):
    """How many of the six pure colours of the test video a picture of the screen has."""
    data = subprocess.run([str(engine), "-loglevel", "error", "-i", str(shots / name), "-vf", "scale=320:200:flags=neighbor", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], capture_output=True, timeout=60).stdout
    found = {}
    for i in range(0, len(data) - 2, 3):
        # The colours of a screen are not exact.
        parts = [2 if v > 190 else 0 if v < 70 else 1 for v in data[i : i + 3]]
        if 1 not in parts and len(set(parts)) == 2:
            found[tuple(parts)] = found.get(tuple(parts), 0) + 1
    return sum(1 for n in found.values() if n > 150)


def give(path):
    """Opens a file as the file manager does."""
    subprocess.Popen(["open", "-a", "/Applications/IngUn Photos.app", str(path)] if mac else [str(program), str(path)])


install()
until("the app is installed", program.exists)
engine = program.resolve().with_name("ffmpeg.exe" if windows else "ffmpeg")
check = out(program, "--check")
print("   ", check.replace("\n", "\n    "))
if "IngUn Photos" not in check or "ffmpeg version" not in check:
    raise SystemExit("FAILED: something is missing in the package")

folder = shots.parent / "opened"
folder.mkdir(exist_ok=True)
picture, video = folder / "ภาพ one.jpg", folder / "film two.mp4"
subprocess.run([str(engine), "-loglevel", "error", "-y", "-f", "lavfi", "-i", "mandelbrot=s=1600x1000", "-frames:v", "1", "-update", "1", str(picture)], check=True)
subprocess.run([str(engine), "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1280x720:d=20", "-pix_fmt", "yuv420p", "-c:v", "libx264", str(video)], check=True)

if windows:
    read = lambda key: out("reg", "query", rf"HKCU\{key}")
    listed = read(r"Software\IngUn\Photos\Capabilities\FileAssociations")
    ends = [line.split()[0] for line in listed.splitlines() if "IngUnPhotos." in line]
    print("    offered for:", *ends)
    if len(ends) != 29 or ".heic" not in ends or "IngUn Photos" not in read(r"Software\RegisteredApplications"):
        raise SystemExit("FAILED: Windows does not know what the app opens")
    print("ok: Windows can offer it as the default app")
elif not mac:
    subprocess.run(["desktop-file-validate", "/usr/share/applications/com.ingun.photos.desktop"], check=True)
    subprocess.run(["xdg-mime", "default", "com.ingun.photos.desktop", "image/jpeg"], check=True)
    if out("xdg-mime", "query", "default", "image/jpeg") != "com.ingun.photos.desktop":
        raise SystemExit("FAILED: it cannot become the default app")
    print("ok: it can become the default app")

give(picture)
until("it runs", running, 30)
until("and has its folder", (home / "instance").exists, 30)
time.sleep(12)
shot("picture.png")
give(video)
time.sleep(10)
shot("video.png")
before, now = bars("picture.png"), bars("video.png")
print(f"    pure colours on the screen: {before} with the picture, {now} with the video")
if now < 5 and not mac:
    raise SystemExit("FAILED: the window does not show the video")
if len(running()) != 1:
    raise SystemExit(f"FAILED: a second file started a second app: {running()}")
print("ok: a second file opens in the same window;", running()[0])

if windows:
    # As src/update.rs does it, while the app still runs.
    old = running()[0].split()[0]
    subprocess.run([str(setup), "/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/UPDATE"], check=True, timeout=240)
    until("the update opens the app again", lambda: running() and running()[0].split()[0] != old, 40)
    time.sleep(8)
    shot("updated.png")
    subprocess.run([str(program.with_name("unins000.exe")), "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"], check=True, timeout=120)
    until("it can be removed", lambda: not program.exists())
    if "IngUn Photos" in read(r"Software\RegisteredApplications") or "FileAssociations" in read(r"Software\IngUn\Photos\Capabilities"):
        raise SystemExit("FAILED: entries stay in the registry")
    print("ok: and leaves no entries behind")
elif not mac:
    subprocess.run(["pkill", "-x", "ingun-photos"])
    subprocess.run(["sudo", "apt-get", "remove", "-qy", "ingun-photos"], check=True, stdout=subprocess.DEVNULL)
    until("it can be removed", lambda: not pathlib.Path("/usr/lib/ingun-photos").exists() and not os.path.lexists(program))
