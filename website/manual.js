{
const $ = id => document.getElementById(id), root = document.documentElement;
const store = (k, v) => { try { if (v === undefined) return localStorage[k]; localStorage[k] = v } catch {} };
const { GROUPS, PAGES, QUIZ } = window.MANUAL;
const DEVICES = [["windows", "Windows"], ["mac", "Mac"], ["linux", "Linux"], ["android", "Android"]];
let lang = store("lang") || (/^th/i.test(navigator.language) ? "th" : "en");
let device = store("manualDevice"); if (!DEVICES.some(d => d[0] === device)) device = /Android/i.test(navigator.userAgent) ? "android" : /Mac/i.test(navigator.userAgent) ? "mac" : /Linux/i.test(navigator.userAgent) ? "linux" : "windows";
let read = new Set((store("manualRead") || "").split(",").filter(id => PAGES.slice(1).some(p => p.id === id)));
const TOTAL = PAGES.length - 1; // the welcome page is not a chapter
let page = PAGES[0];
const L = (th, en) => lang === "th" ? th : en, T = p => p[lang === "th" ? "th" : "en"];
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e };
const button = (cls, text, f) => { const b = el("button", cls, text); b.type = "button"; b.onclick = f; return b };

/* The mascot is the logo with an empty face (img/cat.webp), so the face can change. */
const INK = "#0b0e25", eye = (x, y = 446) => `<ellipse cx="${x}" cy="${y}" rx="25" ry="33" fill="${INK}" stroke="none"/><circle cx="${x + 8}" cy="${y - 13}" r="7" fill="#fff" stroke="none"/>`;
const EYES = {
  open: `<g class="lid">${eye(416)}${eye(603)}</g>`,
  happy: `<path d="M388 458q28-40 56 0M575 458q28-40 56 0"/>`,
  wink: `${eye(416)}<path d="M575 452q28-28 56 0"/>`,
  sleep: `<path d="M388 440q28 32 56 0M575 440q28 32 56 0"/>`,
  look: [416, 603].map(x => `<circle cx="${x}" cy="446" r="37" fill="#fff" stroke-width="12"/><circle cx="${x + 12}" cy="450" r="17" fill="${INK}" stroke="none"/>`).join("")
};
EYES.wow = EYES.open;
const shell = inside => `<svg class="cat" viewBox="200 125 620 670" aria-hidden="true"><image href="img/cat.webp" x="200" y="125" width="620" height="670"/><g fill="none" stroke="${INK}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round">${inside}</g></svg>`;
const cat = (mood = "open") => shell(`<g stroke="none" fill="#ffb3cd"><ellipse cx="366" cy="500" rx="22" ry="13"/><ellipse cx="653" cy="500" rx="22" ry="13"/></g>${EYES[mood] || EYES.open}<path d="M490 468q0-8 10-8h22q10 0 10 8 0 10-21 24-21-14-21-24z" fill="${INK}" stroke="none"/>${mood === "wow" ? `<ellipse cx="511" cy="524" rx="17" ry="19" fill="${INK}" stroke="none"/>` : `<path d="M450 496q2 20 28 20 33 0 33-26 0 26 33 26 26 0 28-20"/>`}`);
/* The same logo with a job drawn where the face was. */
const JOBS = {
  light: `<circle cx="511" cy="465" r="34"/><path d="M511 388v14M511 528v14M434 465h14M574 465h14M457 411l10 10M555 509l10 10M457 519l10-10M555 421l10-10"/>`,
  crop: `<path d="M455 390v125h125M425 420h125v125"/>`,
  video: `<rect x="420" y="410" width="182" height="116" rx="16"/><path d="M490 440l44 28-44 28z" fill="${INK}"/>`,
  files: `<path d="M455 395h75l40 40v105H455zM530 395v40h40"/>`,
  opens: `<rect x="415" y="410" width="120" height="116" rx="14"/><path d="M505 468h110M580 434l35 34-35 34"/>`,
  tour: `<rect x="415" y="400" width="80" height="60" rx="10"/><rect x="527" y="400" width="80" height="60" rx="10"/><rect x="415" y="488" width="80" height="60" rx="10"/><rect x="527" y="488" width="80" height="60" rx="10"/>`,
  touch: `<path d="M440 420v-20h142v20M511 400v136M480 536h62"/>`,
  save: `<path d="M511 390v92m-40-38 40 40 40-40M430 500v40h162v-40"/>`,
  film: `<rect x="415" y="405" width="90" height="56" rx="10"/><rect x="519" y="405" width="90" height="56" rx="10"/><path d="M415 502h194M415 540h110M512 480v80"/>`,
  organise: `<path d="M511 540s-92-46-92-100a48 48 0 0 1 92-22 48 48 0 0 1 92 22c0 54-92 100-92 100z"/>`,
  help: `<path d="M475 432q0-40 38-40t38 36q0 26-38 44v18M513 528v2"/>`
};
const badge = id => shell(JOBS[id]);

const keyText = s => device !== "mac" ? s : s === "Delete" ? "⌫" : s.replace("Ctrl+", "⌘").replace("Shift+", "⇧");
/* [[Ctrl+F]] is a key, {{Copy}} a button in the app. */
const inline = s => s.replace(/\[\[(.+?)\]\]/g, (_, k) => `<kbd>${keyText(k)}</kbd>`).replace(/\{\{(.+?)\}\}/g, `<b class="ui">$1</b>`);
const plain = s => { const d = new DOMParser().parseFromString(inline(s), "text/html"); d.querySelectorAll("[data-p]").forEach(e => { if (!e.dataset.p.includes(device)) e.remove() }); return d.body };

const TITLES = { adjust: ["ลองเล่น: ปรับแสงและสี", "Try it: light and colour"], crop: ["ลองเล่น: จัดกรอบภาพ", "Try it: frame the photo"], trim: ["ลองเล่น: ตัดวิดีโอ", "Try it: trim a video"], quiz: ["เกมทายว่าภาพนี้ต้องปรับอะไร", "What does this photo need?"] };
const DEMOS = {
  ...window.DEMOS,
  quiz(box) {
    const view = el("div", "d-view"), img = new Image(930, 620), acts = el("div", "d-chips"), say = el("p", "d-say", L("ดูภาพ แล้วเลือกคำตอบ", "Look at the photo and choose")); let last, n = 0, score = 0;
    img.src = "img/photos/temple.webp"; img.alt = L("ภาพโจทย์ วิหารหินที่ถูกปรับให้ผิดเพี้ยน", "The puzzle: a stone temple with one setting pushed wrong"); view.append(img); say.setAttribute("aria-live", "polite");
    const next = () => {
      const all = QUIZ.filter(q => q !== last), q = all[Math.floor(Math.random() * all.length)]; last = q; img.style.filter = q.f;
      acts.replaceChildren(...QUIZ.map(o => button("", L(o.th, o.en), () => { n++; if (o === q) score++; say.textContent = (o === q ? L("ถูกต้อง ", "Right. ") : L("ยังไม่ใช่ ", "Not quite. ")) + L(q.why, q.whyEn) + L(` ได้ ${score} จาก ${n}`, ` Score ${score} of ${n}.`); next(); acts.firstChild.focus({ preventScroll: true }) })));
    };
    box.append(view, acts, say); next();
  }
};

const drawNav = () => {
  $("nav").replaceChildren(...GROUPS.flatMap(g => [el("h2", "", L(g.th, g.en)), ...PAGES.filter(p => p.g === g.id).flatMap(p => { const n = PAGES.indexOf(p), a = el("a"); a.href = "#" + p.id; const t = el("span", "tick" + (read.has(p.id) ? " y" : ""), read.has(p.id) ? "" : n || ""); if (!n) t.innerHTML = cat("happy"); if (read.has(p.id)) { t.setAttribute("role", "img"); t.setAttribute("aria-label", L("อ่านแล้ว", "Read")) } a.append(t, el("span", "", T(p).t)); if (p !== page) return a; a.setAttribute("aria-current", "page"); return [a, ...(n ? [...$("page").querySelectorAll("h2")].map((h, i) => { const x = el("a", "sub", `${n}.${i + 1} ${h.textContent}`); x.href = "#" + h.id; return x }) : [])] })]));
  const n = read.size, all = TOTAL, d = el("div"), b = el("div", "bar"), i = el("i"); i.style.width = n / all * 100 + "%"; b.append(i);
  d.append(el("span", "", n === all ? L("อ่านครบทุกบทแล้ว เก่งมาก", "Every page read. Well done!") : L(`อ่านแล้ว ${n} จาก ${all} บท`, `${n} of ${all} pages read`)), b); $("score").innerHTML = cat(n === all ? "happy" : n ? "open" : "sleep"); $("score").append(d);
};
const done = id => { if (read.has(id) || id === PAGES[0].id) return; read.add(id); store("manualRead", [...read].join(",")); drawNav(); if (read.size === TOTAL) party() };
const party = () => { if ($("page").querySelector(".party")) return; const b = el("div", "party"); b.innerHTML = cat("happy"); b.append(el("b", "", L("อ่านครบทุกบทแล้ว", "You have read every page")), el("p", "", L("น้อง IngUn ภูมิใจในตัวคุณ ไปถ่ายรูปกันเถอะ", "The IngUn cat is proud of you. Time to take some photos."))); $("page").querySelector(".next").before(b) };

let watch;
const render = (scroll = true) => {
  const [id, part] = decodeURIComponent(location.hash.slice(1)).split("/"); page = PAGES.find(p => p.id === id) || PAGES[0];
  const p = T(page), at = PAGES.indexOf(page), main = $("page"), body = el("div"), home = at === 0;
  root.lang = lang; document.title = (home ? "" : p.t + " | ") + L("คู่มือใช้งาน IngUn Photos", "IngUn Photos user guide");
  if (home) { const h = el("div", "hello"), t = el("div"), go = el("a", "btn", L("เริ่มจากปรับแสงและสี", "Start with light and colour")); go.href = "#light"; t.append(el("h1", "", p.h), el("p", "sum", p.s), go); h.innerHTML = cat("happy"); h.prepend(t); body.append(h) }
  else { const g = GROUPS.find(g => g.id === page.g), h = el("div", "top"), t = el("div"); t.append(el("p", "crumb", L("บทที่ ", "Chapter ") + at + " / " + L(g.th, g.en)), el("h1", "", p.t), el("p", "sum", p.s)); h.innerHTML = cat(page.mood); h.prepend(t); body.append(h) }
  const dev = el("div", "dev"); dev.setAttribute("role", "group"); dev.setAttribute("aria-label", L("อุปกรณ์ของคุณ", "Your device"));
  DEVICES.forEach(([k, n]) => { const b = button("", n, () => { device = k; store("manualDevice", k); const y = scrollY; render(false); scrollTo(0, y); $("page").querySelector('.dev [aria-pressed="true"]').focus({ preventScroll: true }) }); b.setAttribute("aria-pressed", k === device); dev.append(b) });
  const text = plain(p.b); if (p.b.includes("data-p=")) body.append(dev); body.append(...text.childNodes);
  body.querySelectorAll("h2").forEach((h, i) => h.id = page.id + "/" + (i + 1));
  body.querySelectorAll(".tip,.warn").forEach(t => { const d = el("div"); d.append(...t.childNodes); t.innerHTML = cat(t.dataset.mood || (t.className === "tip" ? "wink" : "wow")); t.append(d) });
  body.querySelectorAll("[data-shot]").forEach(f => { const c = el("figcaption", "", f.textContent), box = el("div", "fr"), i = f.classList.contains("ph") ? new Image(540, 1200) : new Image(1600, 1000); i.loading = "lazy"; i.alt = c.textContent; box.append(i); f.replaceChildren(box, c) });
  body.querySelectorAll("[data-demo]").forEach(b => { const k = b.dataset.demo, h = el("div", "h"), d = el("div"); b.className = "demo"; h.innerHTML = cat("wink"); h.append(el("span", "", L(...TITLES[k]))); b.append(h, d); DEMOS[k](d, L) });
  body.querySelectorAll("[data-cards]").forEach(c => { c.className = "cards"; c.dataset.cards.split(" ").forEach((id, i) => { const q = PAGES.find(x => x.id === id), a = el("a"), s = el("span"); a.href = "#" + id; a.style.setProperty("--k", ["var(--skysoft)", "var(--mintsoft)", "var(--greensoft)"][i % 3]); a.innerHTML = badge(id); s.append(el("b", "", T(q).t), el("small", "", T(q).s)); a.append(s); c.append(a) }) });
  const nx = el("div", "next"); [[at - 1, L("ก่อนหน้า", "Previous")], [at + 1, L("บทต่อไป", "Next")]].forEach(([i, l]) => { const q = PAGES[i] || (i > 0 && PAGES[0]); if (!q) return; const a = el("a"); a.href = "#" + q.id; a.append(el("small", "", PAGES[i] ? l : L("จบแล้ว", "The end")), document.createTextNode(PAGES[i] ? T(q).t : L("กลับหน้าแรกของคู่มือ", "Back to the first page"))); nx.append(a) }); body.append(nx);
  main.replaceChildren(...body.childNodes);
  $("skip").textContent = L("ข้ามไปเนื้อหา", "Skip to content"); $("here").textContent = L("คู่มือใช้งาน", "User guide"); $("get").textContent = L("สถานะแอพ", "App status");
  $("lang").textContent = L("English", "ไทย"); $("lang").lang = L("en", "th"); $("q").placeholder = L("ค้นหาในคู่มือ", "Search the guide"); $("q").setAttribute("aria-label", $("q").placeholder); $("menu").textContent = L("สารบัญ", "Contents");
  themeButton(); shots(); drawNav(); if (read.size === TOTAL) party();
  watch?.disconnect(); watch = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) done(page.id) }); watch.observe(nx);
  if (scroll) { const h = part && document.getElementById(page.id + "/" + part); h ? h.scrollIntoView() : scrollTo(0, 0) }
};
const open = v => { $("side").classList.toggle("open", v); $("menu").setAttribute("aria-expanded", v) };
$("skip").onclick = e => { e.preventDefault(); $("page").focus() };
$("menu").onclick = () => { $("q").value = ""; find(); open(!$("side").classList.contains("open")) };
const find = () => {
  const q = $("q").value.trim().toLowerCase(); $("nav").hidden = $("score").hidden = !!q; $("hits").hidden = !q; if (!q) return;
  const words = q.split(/\s+/), out = [];
  PAGES.forEach(p => {
    const parts = [[p.id, T(p).t, T(p).t + " " + T(p).s + " "]]; let n = 0;
    for (const e of plain(T(p).b).children) { if (e.tagName === "H2") parts.push([p.id + "/" + ++n, T(p).t + ": " + e.textContent, e.textContent + " "]); else parts.at(-1)[2] += [...e.querySelectorAll("li,summary,p,td")].map(x => x.textContent).join(" ") + (e.children.length && e.querySelector("li,summary,p,td") ? " " : e.textContent + " ") }
    parts.forEach(([id, t, s]) => { const low = (t + " " + s).toLowerCase(); if (words.every(w => low.includes(w))) out.push([words.every(w => t.toLowerCase().includes(w)) ? 0 : 1, id, t, s.replace(/\s+/g, " ")]) });
  });
  out.sort((a, b) => a[0] - b[0]);
  $("hits").replaceChildren(...out.slice(0, 12).map(([, id, t, s]) => {
    const a = el("a"), m = el("small"), i = Math.max(0, s.toLowerCase().indexOf(words[0])), from = Math.max(0, i - 24); a.href = "#" + id; a.append(el("b", "", t));
    if (s.toLowerCase().includes(words[0])) m.append((from ? "…" : "") + s.slice(from, i).replace(/^[\u0e31\u0e33-\u0e3a\u0e47-\u0e4e]+/, ""), el("mark", "", s.slice(i, i + words[0].length)), s.slice(i + words[0].length, i + 60) + "…"); a.append(m); return a;
  }));
  if (!out.length) { const d = el("div", "none"); d.innerHTML = cat("look"); d.append(el("p", "", L("ไม่เจอคำนี้ ลองใช้คำที่สั้นลง", "Nothing found. Try a shorter word."))); $("hits").append(d) }
};
$("q").oninput = () => { find(); open(!!$("q").value.trim()) };
$("side").addEventListener("click", e => { if (e.target.closest("a")) { open(false); $("q").value = ""; find() } });
addEventListener("keydown", e => { if (e.key === "Escape") open(false); if (e.key === "/" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $("q").focus() } });
const dark = () => root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme:dark)").matches;
const shots = () => $("page").querySelectorAll("[data-shot]").forEach(f => { const i = f.querySelector("img"), s = window.SHOT(f.dataset.shot, lang, dark()); if (i.getAttribute("src") !== s) i.src = s });
const themeButton = () => { $("theme").innerHTML = dark() ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z"/></svg>'; $("theme").setAttribute("aria-label", dark() ? L("ใช้โทนสว่าง", "Use the light theme") : L("ใช้โทนมืด", "Use the dark theme")) };
$("theme").onclick = () => { root.dataset.theme = dark() ? "light" : "dark"; store("theme", root.dataset.theme); themeButton(); shots() };
matchMedia("(prefers-color-scheme:dark)").addEventListener("change", () => { themeButton(); shots() });
$("lang").onclick = () => { lang = L("en", "th"); store("lang", lang); find(); render(false) };
addEventListener("hashchange", () => { render(); $("page").focus({ preventScroll: true }) });
render();
}
