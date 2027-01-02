// Single place for release facts.
// published: false hides every download link and shows "in testing". Set it to true once the files are on the release.
// Links name the version, because releases/latest breaks while a new release has no files yet.
window.RELEASE = {
  published: true,
  repo: "https://github.com/erkawit/ingun-photo",
  version: "1.2.0",
  sums: "https://github.com/erkawit/ingun-photo/releases/tag/v1.2.0",
  // url: the download, alt: a second kind of file, altName: what to call it, requires: the lowest system version
  windows: { url: "https://github.com/erkawit/ingun-photo/releases/download/v1.2.0/IngUn-Photos-Setup-x64.exe", alt: "https://github.com/erkawit/ingun-photo/releases/download/v1.2.0/IngUn-Photos-Portable-x64.zip", altName: "Portable (.zip)", size: "11.5 MB", requires: "Windows 10 1809+, 64-bit" },
  mac: { url: "https://github.com/erkawit/ingun-photo/releases/download/v1.2.0/IngUn-Photos-macOS-universal.dmg", alt: "", altName: "", size: "25.5 MB", requires: "macOS 12+, Apple / Intel" },
  linux: { url: "https://github.com/erkawit/ingun-photo/releases/download/v1.2.0/IngUn-Photos-Linux-x64.deb", alt: "https://github.com/erkawit/ingun-photo/releases/download/v1.2.0/IngUn-Photos-Linux-x64.rpm", altName: "Fedora (.rpm)", size: "10.0 MB", requires: "Ubuntu 22.04+, Debian 12+, Fedora 38+" },
  android: { url: "https://github.com/erkawit/ingun-photo/releases/download/v1.2.0/IngUn-Photos.apk", alt: "", altName: "", size: "2.4 MB", requires: "Android 8.0+" },
  // What the apps do. The table shows once there are rows.
  // [Thai, English, Windows, Mac, Linux, Android]: true, false or "untested" (built, not tried yet).
  features: [
    ["รูปและวิดีโอตามวัน อัลบั้ม รายการโปรด และค้นหา", "Photos and videos by day, albums, favourites and search", true, true, true, true],
    ["หารูปซ้ำ และทำคอลลาจ", "Find duplicates, and make collages", true, true, true, true],
    ["ให้ดาว ติดป้ายกำกับ และแก้ไขหลายรูปพร้อมกัน", "Stars, labels, and editing many photos at once", true, true, true, false],
    ["ครอบตัด แสงสี ฟิลเตอร์ ข้อความ สติกเกอร์ วาด", "Crop, light and colour, filters, text, stickers, drawing", true, true, true, true],
    ["ลบจุด และปิดบังส่วนที่ไม่อยากให้เห็น", "Remove spots, and hide what others should not see", true, true, true, true],
    ["ลบพื้นหลัง และปรับแสงเฉพาะจุด", "Cut out the background, and adjust one area", true, true, true, false],
    ["กลับเป็นต้นฉบับได้หลังบันทึกทับ", "Go back to the original after saving over it", true, true, true, false],
    ["ต่อคลิป ทรานซิชัน ข้อความ และส่งออกถึง 4K", "Join clips, transitions, titles, and export up to 4K", true, true, true, true],
    ["ใส่เพลงในวิดีโอ", "Music in a video", true, true, true, "untested"],
    ["อัดเสียงพูดในแอพ", "Record a voice in the app", false, false, false, "untested"],
    ["กรีนสกรีน ซับไตเติล และจุดคีย์เฟรม", "Green screen, subtitles and key points", true, true, true, false],
    ["CloudShare: ส่งรูปและวิดีโอให้เครื่องใกล้ตัว", "CloudShare: send photos and videos to devices nearby", true, true, true, "untested"],
    ["ส่งไฟล์ให้แอพ IngUn ตัวอื่น", "Hand files to other IngUn apps", "untested", "untested", "untested", "untested"]
  ]
};
