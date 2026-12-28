// The address of a screenshot in img/shots/. The computer app has one for every language and theme. On Android some
// exist in one kind only, so there the language counts before the theme.
window.SHOT = (name, lang, dark) => {
  if (name.startsWith("pc-")) return `img/shots/${name}-${dark ? "dark" : "light"}-${lang}.webp`;
  const both = /-(albums|create|editor-filters|gallery)$/.test(name), english = both ? lang === "en" : /-(settings|video)$/.test(name);
  return `img/shots/${name}-${english ? "en-dark" : "th-light"}.webp`;
};
// Hands-on demos drawn by the browser itself. They are not the app. Used by index.html and manual.html.
// Each takes an empty box and L(thai, english), and fills the box.
{
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e };
const chip = (text, f) => { const b = el("button", "", text); b.type = "button"; b.onclick = f; return b };
const photo = (src, alt) => { const m = new Image(930, 620); m.alt = alt; m.src = src; m.draggable = false; return m };
const range = (min, max, value, label) => { const i = el("input"); i.type = "range"; i.min = min; i.max = max; i.value = value; i.setAttribute("aria-label", label); return i };
const press = (box, on) => [...box.children].forEach(b => b.setAttribute("aria-pressed", b === on));
const signed = v => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v);

const setting = (label, min, max, f, step = 1, unit = "") => {
  const l = el("label"), out = el("output", "", "0" + unit), i = range(min, max, 0, label); i.step = step;
  i.oninput = () => { out.textContent = signed(+i.value) + unit; f() };
  l.append(el("span", "", label), out, i);
  return { l, get v() { return +i.value }, set v(x) { i.value = x; out.textContent = signed(x) + unit } };
};

window.DEMOS = {
  adjust(box, L) {
    const view = el("div", "d-view"), after = el("div", "d-after"), alt = L("วิหารหินแกะสลักหลังพุ่มไม้", "A carved stone temple behind green bushes");
    const img = photo("img/photos/temple.webp", ""), cut = range(0, 100, 50, L("เลื่อนเพื่อเทียบก่อนและหลังแต่ง", "Slide to compare before and after"));
    after.append(img);
    view.append(photo("img/photos/temple.webp", alt), after, el("span", "d-tag l", L("ก่อน", "Before")), el("span", "d-tag r", L("หลัง", "After")), el("div", "d-bar"), cut);
    cut.oninput = () => view.style.setProperty("--cut", cut.value + "%");
    const chips = el("div", "d-chips"), sets = el("div", "d-sets");
    const draw = () => {
      const [b, c, s, w] = all.map(x => x.v);
      img.style.filter = `brightness(${1 + b / 125}) contrast(${1 + c / 125}) saturate(${1 + s / 100})`;
      view.style.setProperty("--warm", Math.abs(w) / 110); view.style.setProperty("--tone", w < 0 ? "#0080ff" : "#ff8a00");
    };
    const slid = () => { press(chips); draw() };
    const all = [L("ความสว่าง", "Brightness"), L("คอนทราสต์", "Contrast"), L("ความสดของสี", "Saturation"), L("ความอุ่น", "Warmth")].map(t => setting(t, -100, 100, slid));
    sets.append(...all.map(x => x.l));
    [[L("ภาพเดิม", "Original"), 0, 0, 0, 0], [L("สดใส", "Vivid"), 8, 22, 55, 10], [L("แดดเย็น", "Golden hour"), 4, 12, 15, 55], [L("ฟ้าหม่น", "Overcast"), -8, 10, -30, -60], [L("ขาวดำ", "Black and white"), 4, 35, -100, 0]]
      .forEach(([t, ...v]) => { const b = chip(t, () => { all.forEach((x, i) => x.v = v[i]); press(chips, b); draw() }); chips.append(b) });
    box.append(view, chips, sets);
    chips.children[2].click();
  },

  crop(box, L) {
    const W = 930, H = 620, view = el("div", "d-view"), pic = el("div", "d-pic"), frame = el("div", "d-crop"), say = el("p", "d-say");
    pic.append(photo("img/photos/beach.webp", L("ครอบครัวยืนโบกมืออยู่ริมทะเล", "A family waving by the sea"))); view.append(pic, frame);
    frame.tabIndex = 0; frame.setAttribute("role", "group"); frame.setAttribute("aria-label", L("กรอบภาพ ใช้ปุ่มลูกศรเลื่อน", "Crop frame, move it with the arrow keys"));
    let r = 1, x = .85, y = .5, flip = 1; // x and y: 0 to 1 within the room left over
    const chips = el("div", "d-chips"), sets = el("div", "d-sets"), zoom = 0.9;
    const size = () => { const h = Math.min(H, W / r) * zoom; return [h * r, h] };
    const draw = () => {
      const [w, h] = size(), a = turn.v;
      Object.assign(frame.style, { width: w / W * 100 + "%", height: h / H * 100 + "%", left: x * (W - w) / W * 100 + "%", top: y * (H - h) / H * 100 + "%" });
      const t = Math.abs(a) * Math.PI / 180;
      pic.style.transform = `rotate(${a}deg) scale(${(Math.cos(t) + Math.sin(t) * W / H) * flip}, ${Math.cos(t) + Math.sin(t) * W / H})`;
      say.textContent = L(`ลากกรอบบนภาพเพื่อเลือกส่วนที่เก็บ ภาพที่ได้ ${Math.round(w)} × ${Math.round(h)} พิกเซล`, `Drag the frame to choose what stays. Result: ${Math.round(w)} × ${Math.round(h)} pixels`);
    };
    const turn = setting(L("หมุนให้ตรง", "Straighten"), -10, 10, draw, .1, "°");
    const move = (dx, dy) => { const [w, h] = size(); x = Math.max(0, Math.min(1, x + dx / Math.max(1, W - w))); y = Math.max(0, Math.min(1, y + dy / Math.max(1, H - h))); draw() };
    let from;
    frame.onpointerdown = e => { from = [e.clientX, e.clientY]; frame.setPointerCapture(e.pointerId) };
    frame.onpointermove = e => { if (!from) return; const k = W / view.clientWidth; move((e.clientX - from[0]) * k, (e.clientY - from[1]) * k); from = [e.clientX, e.clientY] };
    frame.onpointerup = frame.onpointercancel = () => from = null;
    frame.onkeydown = e => { const d = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key]; if (d) { e.preventDefault(); move(...d) } };
    [["1:1", 1], ["4:5", 4 / 5], ["3:2", 3 / 2], ["16:9", 16 / 9], ["9:16", 9 / 16]].forEach(([t, v]) => { const b = chip(t, () => { r = v; press(chips, b); draw() }); chips.append(b) });
    const mirror = chip(L("กลับซ้ายขวา", "Flip"), () => { flip = -flip; draw() }), row = el("div", "d-chips"); row.append(mirror);
    sets.append(turn.l, row); box.append(view, chips, sets, say);
    chips.firstChild.click();
  },

  trim(box, L) {
    const view = el("div", "d-view"), v = el("video"), line = el("div", "d-line"), shade = el("i"), head = el("u"), chips = el("div", "d-chips"), say = el("p", "d-say");
    view.style.aspectRatio = "16/9";
    Object.assign(v, { src: "img/bee.mp4", poster: "img/bee-poster.webp", muted: true, playsInline: true, preload: "metadata" }); v.setAttribute("aria-label", L("วิดีโอตัวอย่าง ผึ้งบนดอกไม้", "Sample video of a bee on a flower"));
    const LEN = 4, STEP = 100, GAP = 12; // the sample is four seconds long; handles stay at least half a second apart
    const a = range(0, STEP, 15, L("จุดเริ่ม", "Start")), b = range(0, STEP, 75, L("จุดจบ", "End"));
    let speed = 1, tick;
    const at = i => i.value / STEP * LEN, secs = s => s.toFixed(1);
    const mark = t => line.style.setProperty("--at", `calc(${t / LEN * 100}% - 1px)`);
    const draw = () => {
      line.style.setProperty("--a", a.value + "%"); line.style.setProperty("--b", b.value + "%");
      say.textContent = L(`เก็บช่วง ${secs(at(a))} ถึง ${secs(at(b))} วินาที เมื่อเล่นที่ ${speed}× จะยาว ${secs((at(b) - at(a)) / speed)} วินาที`, `Keeps ${secs(at(a))} to ${secs(at(b))} seconds. At ${speed}× it lasts ${secs((at(b) - at(a)) / speed)} seconds.`);
    };
    const seek = t => { v.currentTime = t; mark(t) };
    const loop = () => { if (!box.isConnected) return v.pause(); if (v.currentTime >= at(b) || v.currentTime < at(a) - .1 || v.ended) { v.currentTime = at(a); if (v.ended || v.paused) v.play() } mark(v.currentTime); tick = requestAnimationFrame(loop) };
    const stop = () => { v.pause(); cancelAnimationFrame(tick); tick = 0; play.textContent = L("เล่น", "Play") };
    const play = chip(L("เล่น", "Play"), () => { if (tick) return stop(); seek(at(a)); v.playbackRate = speed; v.play().catch(stop); play.textContent = L("หยุด", "Pause"); tick = requestAnimationFrame(loop) });
    play.className = "d-play";
    a.oninput = () => { a.value = Math.min(a.value, b.value - GAP); if (tick) stop(); seek(at(a)); draw() };
    b.oninput = () => { b.value = Math.max(b.value, +a.value + GAP); if (tick) stop(); seek(at(b)); draw() };
    const speeds = [.5, 1, 2].map(s => { const c = chip(s + "×", () => { speed = v.playbackRate = s; speeds.forEach(x => x.setAttribute("aria-pressed", x === c)); draw() }); c.setAttribute("aria-label", L("ความเร็ว ", "Speed ") + s + "×"); return c });
    chips.append(play, ...speeds); view.append(v); line.append(shade, head, a, b); box.append(view, line, chips, say);
    speeds[1].click(); mark(at(a));
  }
};
}
