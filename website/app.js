{
const $ = id => document.getElementById(id), root = document.documentElement, R = window.RELEASE;
const EN = {
  skip: "Skip to content", n1: "Edit photos", n2: "Trim video", n3: "First version", n4: "Download", n5: "User guide", n6: "User guide",
  h1: "Edit photos and trim video in one app", sub: "IngUn Photos is an app to view, organise and edit photos and video, for Windows, Mac, Linux and Android.",
  s1: "Library", s2: "All photos", s2b: "All photos", s3: "Videos", s4: "Favourites", s5: "Albums", s6: "Beach trip", s7: "Good food", s8: "Yesterday", s9: "Last week", p1: "Save", p2: "Brightness", p3: "Saturation", p4: "Warmth",
  cap: "A drawing of where the design is heading. The real app may look different.",
  a1: "Adjust light and colour, and check against the original", a2: "Slide the line across the photo to see before and after. Start from a ready-made look, then fine-tune it.", demo: "Try it right here. This is a demo in your browser, not the app itself.",
  c1: "Crop a photo to fit where it is going", c2: "1:1 for a profile picture, 16:9 for a video cover, 9:16 for a story. If the horizon leans, straighten it in the same place.",
  v1: "Trim a video down to the part worth keeping", v2: "Drag the two green edges to choose the start and end, then play it slower or faster.",
  f0: "What we intend for the first version", f00: "The app is still in development, and this list is the plan. When it opens for download, this page will say what really works on each system.",
  f1: "Organise photos and video", f1b: "See every photo and video on your device in one place, and make it the main app for opening pictures.",
  f2: "Edit photos and video", f2b: "A full set of tools for detailed work that stays easy to use.",
  f3: "Computers: Windows, Mac and Linux", f3b: "The complete toolset, laid out for a large screen, mouse and keyboard.",
  f4: "Phones: Android", f4b: "Takes the place of the gallery that came with your phone, with photo editing and video trimming by touch.",
  f5: "Light, and easy on the eyes", f5b: "Opens fast, asks little of your device, comes in dark and light, and speaks several languages.",
  f6: "Updates itself", f6b: "The app tells you about a new version and installs it for you.",
  w1: "Hand work over to the other IngUn apps", w2: "IngUn Photos is planned to work with the company’s other apps, so you do not have to save a file and go looking for it again. Choose a name to see that app.",
  w3: "Open pictures from a folder to view and edit in Photos", w4: "Open pictures from the web or your downloads", w5: "Pack several pictures together before sending", w6: "Check that a file you received is safe",
  t1: "What this version does", t2: "Feature", d1: "Download IngUn Photos", d2: "Not open for download yet. The system versions it needs will be listed here together with the installers.", d3: "Read the guide while you wait", d4: "SHA-256 values for this version",
  dn: "One coffee buys this project a little more time...", db: "Donate with Buy Me a Coffee", co: "All apps by IngUn Soft Tech", src: "Source code on GitHub", top: "Back to top"
};
const nodes = [...document.querySelectorAll("[data-i]")], TH = {};
nodes.forEach(n => TH[n.dataset.i] = n.textContent);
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
};

const SYSTEMS = [["windows", "Windows"], ["mac", "Mac"], ["linux", "Linux"], ["android", "Android"]];
const has = k => R.published && R[k].url;
const button = (k, name) => { const a = document.createElement("a"); a.href = R[k].url; a.className = "btn"; a.append(icon("down"), L("ดาวน์โหลดสำหรับ ", "Download for ") + name); return a };
const wait = text => { const p = document.createElement("p"); p.className = "wait"; p.append(icon("clock"), text); return p };

const render = () => {
  root.lang = lang; nodes.forEach(n => n.textContent = L(TH, EN)[n.dataset.i]);
  $("lang").textContent = L("English", "ไทย"); $("lang").lang = L("en", "th"); themeLabel();
  document.title = L("IngUn Photos | แอพจัดการและแต่งรูปกับวิดีโอ", "IngUn Photos | View, organise and edit photos and video");
  const ready = SYSTEMS.filter(([k]) => has(k));
  $("herodl").replaceChildren(...(ready.length ? ready.map(s => button(...s)) : [wait(L("กำลังพัฒนารุ่นแรก ยังไม่เปิดให้ดาวน์โหลด", "First version in development, not open for download yet"))]));
  $("dev").hidden = $("plan").hidden = !!ready.length; document.querySelector('nav [href="#plan"]').hidden = !!ready.length;
  SYSTEMS.forEach(([k, name]) => {
    const p = R[k], x = $("x-" + k);
    $("d-" + k).replaceChildren(has(k) ? button(k, name) : wait(L("กำลังพัฒนา", "In development")));
    $("m-" + k).textContent = has(k) ? [L("รุ่น ", "Version ") + R.version, p.size, p.requires].filter(Boolean).join(", ") : L("จะแจ้งรุ่นที่ใช้ได้ภายหลัง", "Supported versions to be announced");
    x.hidden = !(has(k) && p.alt); if (p.alt) { x.firstElementChild.href = p.alt; x.firstElementChild.textContent = p.altName }
  });
  $("sums").hidden = !(R.published && R.sums); if (R.sums) $("sums").href = R.sums;
  $("src").hidden = !R.repo; if (R.repo) $("src").href = R.repo;
  $("features").hidden = !(R.published && R.features.length);
  $("feat").replaceChildren(...R.features.map(([th, en, ...on]) => {
    const tr = document.createElement("tr"), c = (t, k) => { const td = document.createElement("td"); td.textContent = t; td.className = k; tr.append(td) };
    c(L(th, en), ""); on.forEach(v => c(v === "untested" ? L("รอทดสอบบนเครื่องจริง", "Awaiting tests on real devices") : v ? L("มี", "Yes") : L("ไม่มี", "No"), v === true ? "y" : "n")); return tr;
  }));
  document.querySelectorAll("[data-demo]").forEach(b => { b.replaceChildren(); window.DEMOS[b.dataset.demo](b, L) });
};
$("lang").onclick = () => { lang = L("en", "th"); store("lang", lang); render() };
document.querySelectorAll("#theme button").forEach(b => b.onclick = () => { root.dataset.theme = b.dataset.t; store("theme", b.dataset.t); themeLabel() });
matchMedia("(prefers-color-scheme:dark)").addEventListener("change", themeLabel);
render();
}
