#!/bin/bash
# Uses the app on a running emulator the way a person would and saves pictures of it.
# smoke.sh RELEASE.apk DEBUG.apk, from the android folder.
set -x
P=com.ingun.photos
SDK=$(adb shell getprop ro.build.version.sdk | tr -d '\r')
mkdir -p shots
shot() { sleep "${2:-2}"; adb exec-out screencap -p > "shots/$1.png"; }
# Goes on after a failure, so that one run shows everything that is wrong.
BAD=0
gone() { BAD=$((BAD + 1)); shot "error-$BAD" 0; }
tap() { python3 tool/ci/tap.py "$@" || gone; }
see() { tap --see "$1"; }
alive() { adb shell pidof $P || gone; }
back() { adb shell input keyevent BACK; sleep 1; }
scan() { adb shell "content call --uri content://media --method scan_volume --arg external_primary" >/dev/null 2>&1 || true
  for f in $(adb shell ls -d '/sdcard/*/Test*/*' '/sdcard/Movies/*' 2>/dev/null | tr -d '\r'); do adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file://$f" >/dev/null; done; sleep 4; }
id_of() { adb shell content query --uri "content://media/external/$1/media" --projection _id:_display_name | tr -d '\r' | grep "$2" | sed 's/.*_id=\([0-9]*\).*/\1/' | tail -1; }
trap 'adb logcat -d > shots/full-log.txt || true' EXIT

adb shell settings put global hide_error_dialogs 1
adb shell settings put system screen_off_timeout 1800000
# The phone says that it has started before its storage is ready.
for i in $(seq 60); do adb shell 'mkdir -p /sdcard/Pictures/TestTravel && touch /sdcard/Pictures/TestTravel/.ready && rm /sdcard/Pictures/TestTravel/.ready' && break; sleep 2; done
adb shell mkdir -p /sdcard/Pictures/TestTravel /sdcard/Pictures/TestFood /sdcard/Movies
adb push ../website/img/photos/{beach,dusk,everest,light,palms,salt,sea,snow,temple,tent,trees}.webp /sdcard/Pictures/TestTravel/
adb push ../website/img/photos/{burger,market,produce,silk}.webp /sdcard/Pictures/TestFood/
adb push ../website/img/photos/tent.webp /sdcard/Pictures/TestFood/tent-copy.webp
adb push ../website/img/bee.mp4 /sdcard/Movies/bee.mp4
scan
adb install -r "$1"
if [ "$SDK" -ge 33 ]; then adb shell cmd locale set-app-locales $P --user 0 --locales th; T=th; else T=en; fi
w() { if [ $T = th ]; then echo "$1"; else echo "$2"; fi; }
R=(READ_EXTERNAL_STORAGE WRITE_EXTERNAL_STORAGE)
[ "$SDK" -ge 33 ] && R=(READ_MEDIA_IMAGES READ_MEDIA_VIDEO POST_NOTIFICATIONS)
[ "$SDK" -ge 29 ] && R+=(ACCESS_MEDIA_LOCATION)

adb shell am start -W -n $P/.MainActivity
shot 01-welcome 3
see "$(w อนุญาต 'Allow access')"
for r in "${R[@]}"; do adb shell pm grant $P android.permission.$r || true; done
adb shell am force-stop $P
adb shell am start -W -n $P/.MainActivity
shot 02-photos-light 5; alive
tap "$(w อัลบั้ม Albums)"; shot 03-albums-light; see TestTravel
tap TestTravel; shot 04-album-light; back
tap "$(w สร้างสรรค์ Create)"; shot 05-create-light
tap "$(w หารูปซ้ำ 'Find duplicates')"; shot 06-duplicates-light 3
adb shell am force-stop $P

# A favorite, and the trash. The app always asks before the trash; from Android 11 on, the phone itself asks after it,
# but Android 12 and later let an app that may read the pictures mark favorites without asking.
N=$(id_of images snow)
adb shell am start -W -a android.intent.action.VIEW -d content://media/external/images/media/$N -t image/webp -p $P; sleep 3
tap "$(w เพิ่มในรายการโปรด 'Add to favorites')"
see "$(w นำออกจากรายการโปรด 'Remove from favorites')"; shot 07-favorite 0
tap "$(w ลบ Delete)"; shot 08-delete-asks 1; see "$(w ถังขยะ trash)"; tap --last "$(w ลบ Delete)"
if [ "$SDK" -ge 30 ]; then shot 09-delete-system 1; tap --last Allow; fi; sleep 2
[ -z "$(id_of images snow)" ] || gone
adb shell am force-stop $P

# As another app, such as IngUn Explorer, opens a picture and a video.
I=$(id_of images temple); V=$(id_of video bee)
adb shell am start -W -a android.intent.action.VIEW -d content://media/external/images/media/$I -t image/webp -p $P
shot 10-viewer-light 3; alive
tap "$(w รายละเอียด Details)"; shot 11-details-light; back
tap "$(w แก้ไข Edit)"; shot 12-editor-light 4
tap "$(w ฟิลเตอร์ Filters)"; sleep 2; tap "$(w สดใส Vivid)"; shot 13-filters-light
tap "$(w ปรับแต่ง Adjust)"; shot 14-adjust-light
tap "$(w ครอป Crop)"; shot 15-crop-light 3; tap 1:1; shot 16-square-light
tap "$(w ข้อความ Text)"; shot 17-text-light
tap --swipe "$(w สติกเกอร์ Stickers)"
tap "$(w โมเสก Mosaic)"; shot 18-mosaic-light
adb shell input swipe 400 900 700 900 600; shot 19-mosaic-drawn-light
tap --last "$(w กรอบ Border)"; shot 20-border-light
tap "$(w บันทึก Save)"; shot 21-save-light
tap "$(w บันทึกเป็นรูปใหม่ 'Save as a new photo')"; shot 22-saved-light 5; alive
adb shell ls -lR /sdcard/Pictures | tee shots/saved.txt | grep -E "$(w แก้ไข edited)"

adb shell am force-stop $P
adb shell am start -W -a android.intent.action.VIEW -d content://media/external/video/media/$V -t video/mp4 -p $P
shot 30-video-light 4; alive
adb shell am force-stop $P
adb shell am start -W -n $P/.VideoActivity -a android.intent.action.EDIT -d content://media/external/video/media/$V -t video/mp4
shot 31-film-light 6; alive
tap "$(w ข้อความ Text)"; shot 32-film-text-light
adb shell input text Bee; sleep 1; tap "$(w ตกลง OK)"; shot 33-film-title-light 3
# A look for the clip, a second copy of it, and a changeover between the two.
Y=$(adb shell wm size | sed 's/.*x//' | tr -d '\r'); if [ "$SDK" -ge 29 ]; then Y=$((Y * 774 / 1000)); else Y=$((Y * 723 / 1000)); fi
tap "$(w กลับ Back)"
adb shell input tap 800 $Y; sleep 2; shot 36-film-clip-light
tap "$(w ฟิลเตอร์ Filters)"; sleep 2; tap "$(w สดใส Vivid)"; shot 37-film-filter-light
tap --swipe "$(w ฟิลเตอร์ Filters)"; tap "$(w ทำสำเนา Duplicate)"; sleep 3
tap "$(w ทรานซิชัน Transition)"; tap "$(w ซูม Zoom)"; shot 38-film-changeover-light 3
tap "$(w ส่งออก Export)"; shot 34-export-light
tap 480p; tap "$(w บันทึกวิดีโอ 'Save video')"
for i in $(seq 40); do sleep 3; adb shell "find /sdcard/Movies /sdcard/DCIM /sdcard/Pictures -name 'film-*.mp4' -size +10k" | grep film- && break; if [ "$i" = 40 ]; then gone; fi; done
shot 35-film-saved-light 6; alive
F=$(adb shell "find /sdcard/Movies /sdcard/DCIM /sdcard/Pictures -name 'film-*.mp4'" | tr -d '\r' | head -1)
adb pull "$F" shots/film.mp4

# Dark, and in English.
adb shell am force-stop $P
[ "$SDK" -ge 33 ] && adb shell cmd locale set-app-locales $P --user 0 --locales en
if [ "$SDK" -ge 29 ]; then
  adb shell cmd uimode night yes; sleep 3
  adb shell am start -W -n $P/.MainActivity; shot 40-photos-dark 5; see Albums
  tap Albums; shot 41-albums-dark
  tap Create; shot 42-create-dark
  tap More; tap Settings; shot 43-settings-dark
  adb shell am start -W -n $P/.EditorActivity -a android.intent.action.EDIT -d content://media/external/images/media/$I -t image/webp
  sleep 4; tap Filters; shot 44-editor-dark 3
  adb shell am force-stop $P
  adb shell am start -W -n $P/.VideoActivity -a android.intent.action.EDIT -d content://media/external/video/media/$V -t video/mp4
  shot 45-film-dark 6; alive
  adb shell cmd uimode night no
fi

# An update from inside the app. Only the debug build can be told where to look.
adb shell am force-stop $P
adb uninstall $P
# Android clears away the old app's window a second later, and would stop the new app with it.
sleep 5
adb install -r "$2"
mkdir -p dist && cp "$2" dist/IngUn-Photos.apk
python3 tool/ci/releases.py 8099 dist/IngUn-Photos.apk > /dev/null 2>&1 & S=$!
adb shell "run-as $P sh -c 'mkdir -p shared_prefs; echo \"<map><string name=\\\"updateSource\\\">http://10.0.2.2:8099</string></map>\" > shared_prefs/settings.xml'"
adb shell am start -W -n $P/.MainActivity
sleep 5; see 9.9.9; shot 50-update
tap "Update now"
shot 51-update-progress 1
sleep 15; see "Allow this app"; shot 52-update-allowed
adb shell appops set $P REQUEST_INSTALL_PACKAGES allow
tap "Open settings"; back; shot 53-update-install 4; see "pdate"; alive
kill $S
! adb logcat -d | grep -A12 "FATAL EXCEPTION" | grep "Process: $P" || BAD=$((BAD + 1))
exit $BAD
