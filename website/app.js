{
const $ = id => document.getElementById(id), root = document.documentElement, R = window.RELEASE;
const EN = {
  skip: "Skip to content", n0: "Screens", n1: "Edit photos", n2: "Trim video", n3: "What it does", n4: "Download", n5: "User guide", n6: "User guide",
  h1: "Edit photos and trim video in one app", sub: "IngUn Photos is an app to view, organise and edit photos and video, for Windows, Mac, Linux and Android.",
  s1: "The library of IngUn Photos on a computer", s2: "The Photos page of IngUn Photos on Android",
  cap: "Screenshots from the version in testing, on a computer and on Android.",
  k1: "The real screens, on a computer", k2: "Choose a screen. Tools are on the left, and their settings on the right.", k3: "And on Android",
  q1: "Photos by day. Tap one to see it full screen", q2: "Adjust light and colour by touch", q3: "Paint a mosaic over what others should not see", q4: "Put a title on a video",
  a1: "Adjust light and colour, and check against the original", a2: "Slide the line across the photo to see before and after. Start from a ready-made look, then fine-tune it.", demo: "Try it right here. This is a demo in your browser, not the app itself.",
  c1: "Crop a photo to fit where it is going", c2: "1:1 for a profile picture, 16:9 for a video cover, 9:16 for a story. If the horizon leans, straighten it in the same place.",
  v1: "Trim a video down to the part worth keeping", v2: "Drag the two green edges to choose the start and end, then play it slower or faster.",
  f0: "What IngUn Photos does", f00: "This list comes from the version in testing and may change before it opens for download.",
  f1: "Organise photos and video", f1b: "See photos by day, make albums and favourites, search, and find duplicates.",
  f2: "Edit photos in detail", f2b: "Crop, light and colour, curves, filters, text, stickers, and removal of spots you do not want.",
  f3: "Edit video", f3b: "Join clips, add transitions, titles and music, and export up to 4K.",
  f4: "Can be your device’s main app", f4b: "Let it open photos and video in place of the app that came with your device. You set this in the app’s settings.",
  f5: "Light, and easy on the eyes", f5b: "Dark and light themes, 12 languages, and an Android installer of about 2 MB.",
  f6: "Updates itself", f6b: "The app looks for new versions, then downloads and installs one when you say so.",
  w1: "Hand work over to the other IngUn apps", w2: "Send pictures from IngUn Photos to the company’s other apps from the More menu. This part is written and waiting for tests. Choose a name to see that app.",
  w3: "Open the folder a picture is kept in", w4: "Open downloaded pictures in Photos", w5: "Pack several pictures together before sending", w6: "Check that a file you received is safe", w7: "Play videos your device cannot play by itself",
  t2: "Feature", d1: "Download IngUn Photos", d2: "Not open for download yet. All versions are being tested. For now, you can see whether your device will be able to run it.", d3: "Read the guide while you wait", d4: "SHA-256 values for this version",
  dn: "One coffee buys this project a little more time...", db: "Donate with Buy Me a Coffee", co: "All apps by IngUn Soft Tech", src: "Source code on GitHub", top: "Back to top"
};
const nodes = [...document.querySelectorAll("[data-i]")], TH = {};
nodes.forEach(n => TH[n.dataset.i] = n.textContent);
const alts = [...document.querySelectorAll("[data-alt]")]; alts.forEach(n => TH[n.dataset.alt] = n.alt);
const store = (k, v) => { try { if (v === undefined) return localStorage[k]; localStorage[k] = v } catch {} };
let lang = store("lang") || (/^th/i.test(navigator.language) ? "th" : "en");
const L = (th, en) => lang === "th" ? th : en;
const icon = k => {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS("http://www.w3.org/2000/svg", "use");
  s.setAttribute("class", "i"); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", "#i-" + k); s.append(u); return s;
};
const isDark = () => root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme:dark)").matches;
const themeLabel = () => {
  const d = isDark(); $("theme").setAttribute("aria-label", L("โทนสี", "Colour theme"));
  document.querySelectorAll("#theme button").forEach(b => { const k = b.dataset.t === "dark"; b.setAttribute("aria-pressed", k === d); b.title = k ? L("โทนมืด", "Dark") : L("โทนสว่าง", "Light"); b.setAttribute("aria-label", b.title) });
  shots();
};

/* Screenshots follow the language and the theme of the page. */
const VIEWS = [
  ["library", "คลังภาพ", "Library", "รูปและวิดีโอทั้งหมดเรียงตามวัน อัลบั้มและโฟลเดอร์อยู่ด้านซ้าย", "All photos and videos by day, with albums and folders on the left."],
  ["photo-adjust", "ปรับแสงสี", "Adjust", "ปรับแสง สี และรายละเอียด พร้อมกราฟแสงของภาพ", "Set light, colour and detail, with a graph of the photo’s tones."],
  ["photo-filters", "ฟิลเตอร์", "Filters", "เห็นผลของแต่ละฟิลเตอร์บนรูปของคุณก่อนเลือก", "See each filter on your own photo before you choose."],
  ["photo-text", "ข้อความ", "Text", "ลาก หมุน และย่อขยายข้อความบนรูปได้โดยตรง", "Drag, turn and resize text right on the photo."],
  ["collage", "คอลลาจ", "Collage", "จัด 2 ถึง 12 รูปในภาพเดียว", "Arrange 2 to 12 photos in one picture."],
  ["film", "ตัดต่อวิดีโอ", "Video editor", "เรียงคลิป รูป และข้อความบนไทม์ไลน์", "Line up clips, photos and titles on the timeline."]
];
let view = VIEWS[1];
const shots = () => {
  const put = (img, name) => { const s = window.SHOT(name, lang, isDark()); if (img.getAttribute("src") !== s) img.src = s };
  document.querySelectorAll("[data-shot]").forEach(i => put(i, i.dataset.shot));
  put($("view"), "pc-" + view[0]); $("viewcap").textContent = $("view").alt = L(view[3], view[4]);
  $("views").setAttribute("aria-label", L("เลือกหน้าจอ", "Choose a screen"));
  if (!$("views").childElementCount) $("views").append(...VIEWS.map(v => { const b = document.createElement("button"); b.type = "button"; b.onclick = () => { view = v; shots() }; return b }));
  [...$("views").children].forEach((b, i) => { b.textContent = L(VIEWS[i][1], VIEWS[i][2]); b.setAttribute("aria-pressed", VIEWS[i] === view) });
};

const SYSTEMS = [["windows", "Windows"], ["mac", "Mac"], ["linux", "Linux"], ["android", "Android"]];
const has = k => R.published && R[k].url;
const button = (k, name) => { const a = document.createElement("a"); a.href = R[k].url; a.className = "btn"; a.append(icon("down"), L("ดาวน์โหลดสำหรับ ", "Download for ") + name); return a };
const wait = text => { const p = document.createElement("p"); p.className = "wait"; p.append(icon("clock"), text); return p };

const render = () => {
  root.lang = lang; nodes.forEach(n => n.textContent = L(TH, EN)[n.dataset.i]); alts.forEach(n => n.alt = L(TH, EN)[n.dataset.alt]);
  $("lang").textContent = L("English", "ไทย"); $("lang").lang = L("en", "th"); themeLabel();
  document.title = L("IngUn Photos | แอพจัดการและแต่งรูปกับวิดีโอ", "IngUn Photos | View, organise and edit photos and video");
  const ready = SYSTEMS.filter(([k]) => has(k));
  $("herodl").replaceChildren(...(ready.length ? ready.map(s => button(...s)) : [wait(L("กำลังทดสอบรุ่นแรก ยังไม่เปิดให้ดาวน์โหลด", "First version in testing, not open for download yet"))]));
  $("dev").hidden = $("test").hidden = !!ready.length;
  SYSTEMS.forEach(([k, name]) => {
    const p = R[k], x = $("x-" + k);
    $("d-" + k).replaceChildren(has(k) ? button(k, name) : wait(L("กำลังทดสอบ", "In testing")));
    $("m-" + k).textContent = [has(k) && L("รุ่น ", "Version ") + R.version, has(k) && p.size, p.requires].filter(Boolean).join(", ");
    x.hidden = !(has(k) && p.alt); if (p.alt) { x.firstElementChild.href = p.alt; x.firstElementChild.textContent = p.altName }
  });
  $("sums").hidden = !(R.published && R.sums); if (R.sums) $("sums").href = R.sums;
  $("src").hidden = !R.repo; if (R.repo) $("src").href = R.repo;
  $("features").hidden = !R.features.length;
  $("feat").replaceChildren(...R.features.map(([th, en, ...on]) => {
    const tr = document.createElement("tr"), c = (t, k) => { const td = document.createElement("td"); td.textContent = t; td.className = k; tr.append(td) };
    c(L(th, en), ""); on.forEach(v => c(v === "untested" ? L("รอทดสอบ", "Awaiting tests") : v ? L("มี", "Yes") : L("ไม่มี", "No"), v === true ? "y" : "n")); return tr;
  }));
  document.querySelectorAll("[data-demo]").forEach(b => { b.replaceChildren(); window.DEMOS[b.dataset.demo](b, L) });
};
$("lang").onclick = () => { lang = L("en", "th"); store("lang", lang); render() };
document.querySelectorAll("#theme button").forEach(b => b.onclick = () => { root.dataset.theme = b.dataset.t; store("theme", b.dataset.t); themeLabel() });
matchMedia("(prefers-color-scheme:dark)").addEventListener("change", themeLabel);
render();
}
