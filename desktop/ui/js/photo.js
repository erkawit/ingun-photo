// The photo editor. Every tool changes the recipe of the photo and the picture is drawn again from the original.
import { api, ask, askText, button, choice, clamp, copy, dialog, drag, endOf, failed, field, h, icon, menu, nameOf, Past, safely, saveSettings, select, slider, state, t, toast, toggle, url } from './core.js'
import { drop, push } from './app.js'
import { FLAT, curveAt, inverse, through } from './gl.js'
import { looks, readCube } from './looks.js'
import { Photo, automatic, count, frameRoom, frameSize, fresh, mapOf, outputSize, readRecipe } from './photo-draw.js'
import { drawLayer, fonts, handles, hits, pictureOf, shapes, stickerList, textStyles } from './layers.js'
import { findSource } from './retouch.js'
import { canWrite, copyCanvas, saveAs, writeCanvas } from './photo-save.js'

const COLOURS = ['#ffffff', '#000000', '#071045', '#0052f5', '#28b7f0', '#1fbf6b', '#ffd34d', '#ff8a1f', '#ff3e4d', '#ff4fa3', '#a259ff', '#8a5a3b']
export const colourPick = (value, change, none) => {
  const box = h('div.swatches'), own = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#ffffff', title: t('ownColour'), oninput: () => pick(own.value) })
  const pick = c => { change(c); [...box.children].forEach(b => b.setAttribute?.('aria-pressed', String(b.c === c))) }
  const one = (c, text) => { const b = h('button', { style: { '--c': c || 'transparent' }, 'aria-label': text || c, 'aria-pressed': String((value || null) === c), onclick: () => pick(c) }, !c && icon('ban', 16)); b.c = c; return b }
  box.append(...none ? [one(null, t('none'))] : [], ...COLOURS.map(c => one(c)), own)
  return box
}
const LIGHT = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'], COLOUR = ['temp', 'tint', 'vibrance', 'saturation'], DETAIL = ['clarity', 'texture', 'dehaze', 'sharpen', 'denoise']
const only = { sharpen: 1, denoise: 1, fade: 1 }
const HUES = ['#e5383b', '#f08c2e', '#e8cf30', '#46b04a', '#2fc0c0', '#3a7be0', '#8a55d8', '#dc4fb0']
export const track = { temp: 'linear-gradient(90deg,#4b8dff,#c9ccd6,#ffb340)', tint: 'linear-gradient(90deg,#4fc05a,#c9ccd6,#d95bd0)', saturation: 'linear-gradient(90deg,#9a9a9a,#c98f8f,#ff4242)' }

/** Sliders for light and colour, shared with the local changes and the film editor. */
export const adjusters = (names, adj, input, change) => names.map(k => slider(t(k), adj[k] || 0, { min: only[k] ? 0 : -100, track: track[k], input: v => { adj[k] = v; input() }, change }))

export async function openPhoto(item, saved = () => { }) {
  let r = fresh(), tool = 'adjust', layer = -1, mask = -1, zoom = 1, px = 0, py = 0, frame = { left: 0, top: 0, w: 1, h: 1 }, dirty = false, bare = false, queued = false, source = item.path, ready = false, looksDrawn = false
  const brush = { size: .06, soft: 60, erase: false }, pen = { pen: 'pen', size: .008, color: '#ff3e4d' }, mend = { kind: 'heal', size: .04, from: null }, cutting = { mode: 'edges', tolerance: 30, back: false }
  const canvas = h('canvas'), over = h('div.overlay'), ringEl = h('i.ring', { hidden: true }), stage = h('div.stage', canvas, over, ringEl), panel = h('aside.panel'), rail = h('nav.rail', { 'aria-label': t('tools') }), under = h('div.under'), wait = h('div.making', t('opening'))
  stage.append(wait)
  const undo = button('undo-2', t('undo'), () => past.go(-1), { only: true, key: 'Ctrl+Z' }), redo = button('redo-2', t('redo'), () => past.go(1), { only: true, key: 'Ctrl+Y' })
  const saveButton = button('save', t('save'), () => save(), { cls: 'main', key: 'Ctrl+S' })
  const el = h('section.page.editor', h('div.top', button('arrow-left', t('back'), () => leave().then(ok => ok !== false && drop(page)), { only: true, key: 'Escape' }), h('div.name', h('b', nameOf(item.path)), h('small.about')), undo, redo,
    button('rotate-ccw', t('startOver'), () => { r = fresh(); layer = mask = -1; kept(); show(tool) }, { only: true }), button('clipboard-copy', t('copyPicture'), safely(async () => { await copyCanvas(await full()); toast(t('copied')) }), { only: true, key: 'Ctrl+C' }),
    button('ellipsis', t('more'), e => menu(e.currentTarget, more()), { only: true }), button('copy-plus', t('saveCopy'), () => saveCopy(), { key: 'Ctrl+Shift+S' }), saveButton), h('div.middle', rail, h('div.center', stage, under), panel))
  const page = push({ el, keys, leave, title: () => nameOf(item.path), end: () => { photo?.end(); watcher.disconnect() }, drop: paths => { const p = paths.find(p => /\.(jpe?g|png|webp|gif|bmp|svg|heic|avif)$/i.test(p)); if (p) addPicture(p) } })
  let photo, past
  const watcher = new ResizeObserver(() => ready && draw())
  watcher.observe(stage)
  const drawHandles = handles(over, () => frame, () => ['text', 'draw', 'layers'].includes(tool) ? r.layers[layer] : null, c => { Object.assign(r.layers[layer], c); draw() }, () => { kept(); show(tool) })
  try {
    photo = new Photo()
    photo.onrestored = () => draw()
    const old = await api('recipe', { path: item.path })
    if (old.recipe && old.original) { source = old.original; r = readRecipe(old.recipe) }
    await photo.open(source, item.modified)
    await photo.ready(r)
  } catch (e) { drop(page); return e.message === 'WebGL 2' ? toast(t('noGraphics')) : toast(t('cannotShow', endOf(item.path).toUpperCase())) }
  ready = true
  wait.remove()
  past = new Past(() => r, v => { r = v; layer = Math.min(layer, r.layers.length - 1); mask = Math.min(mask, r.masks.length - 1); photo.ready(r).then(draw); show(tool) })
  past.change = () => { undo.disabled = !past.canUndo; redo.disabled = !past.canRedo }
  past.change()
  const kept = () => { if (past.keep()) dirty = true; draw() }
  const change = () => { draw() }

  // ---- The picture on the screen ----
  const cropping = () => tool === 'crop'
  const crop = () => cropping() ? [0, 0, 1, 1] : r.geo.crop
  function draw() { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; if (ready) paint() }) } }
  function paint() {
    const [W, H] = frameSize(r.geo, photo.w, photo.h), c = crop(), w = W * c[2], g = H * c[3], room = cropping() ? 60 : 24
    const sw = stage.clientWidth, sh = stage.clientHeight, edge0 = !cropping() && !bare ? frameRoom(r.frame, w, g) : { x: 0, top: 0, bottom: 0 }, fit = Math.min((sw - room) / (w + edge0.x * 2), (sh - room) / (g + edge0.top + edge0.bottom)), k = fit * zoom
    // Never more pixels than the photo or the screen has.
    const view = Math.min(1, devicePixelRatio * k, 4096 / Math.max(w, g)), cw = Math.max(1, Math.round(w * view)), ch = Math.max(1, Math.round(g * view))
    const side = Math.max(photo.w, photo.h) * Math.min(1, view * 1.02), work = side <= 1400 ? 1400 : side <= 2600 ? 2600 : side <= 4096 ? 4096 : Infinity
    photo.finish(cropping() || bare ? { ...r, frame: null, layers: bare ? [] : r.layers } : r, cw, ch, work, { canvas, crop: c, bare, showMask: tool === 'local' && showMask ? mask : -1 })
    const f = canvas.width / cw * w * k, fh = canvas.height / ch * g * k
    px = clamp(px, -Math.max(0, f - sw + 80) / 2, Math.max(0, f - sw + 80) / 2); py = clamp(py, -Math.max(0, fh - sh + 80) / 2, Math.max(0, fh - sh + 80) / 2)
    const left = (sw - f) / 2 + px, top = (sh - fh) / 2 + py, edge = [edge0.x * k, edge0.top * k]
    Object.assign(canvas.style, { left: left + 'px', top: top + 'px', width: f + 'px', height: fh + 'px' })
    canvas.classList.toggle('see', !!r.cut?.steps.length || /png|webp|svg|gif/i.test(endOf(item.path)) || !!r.frame?.clear)
    // Where the whole frame lies, also the parts that are cropped away.
    frame = { left: left + edge[0] - c[0] / c[2] * w * k, top: top + edge[1] - c[1] / c[3] * g * k, w: W * k, h: H * k }
    el.querySelector('.about').textContent = outputSize(r, photo.w, photo.h).join(' × ')
    percent.textContent = Math.round(k * 100) + '%'
    drawHandles(); drawCrop(); drawMask(); histogram?.()
    if (tool === 'looks' && !looksDrawn) { looksDrawn = true; drawLooks() }
  }
  const percent = h('button.percent', { title: t('fit'), onclick: () => zoomTo(1) })
  function zoomTo(z, cx = stage.clientWidth / 2, cy = stage.clientHeight / 2) { z = clamp(z, 1, 30); const f = z / zoom, ox = cx - stage.clientWidth / 2, oy = cy - stage.clientHeight / 2; px = ox - (ox - px) * f; py = oy - (oy - py) * f; zoom = z; draw() }
  stage.addEventListener('wheel', e => { e.preventDefault(); const b = stage.getBoundingClientRect(); zoomTo(zoom * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0018)), e.clientX - b.left, e.clientY - b.top) }, { passive: false })
  const compare = button('square-split-horizontal', t('compare'), null, { only: true, key: '\\' })
  compare.addEventListener('pointerdown', () => { bare = true; draw(); addEventListener('pointerup', () => { bare = false; draw() }, { once: true }) })
  under.append(button('zoom-out', t('zoomOut'), () => zoomTo(zoom / 1.4), { only: true }), percent, button('zoom-in', t('zoomIn'), () => zoomTo(zoom * 1.4), { only: true }), compare)
  /** A place on the screen, in parts of the frame, and in parts of the photo itself. */
  const inFrame = e => { const b = stage.getBoundingClientRect(); return [(e.clientX - b.left - frame.left) / frame.w, (e.clientY - b.top - frame.top) / frame.h] }
  const inPhoto = e => through(mapOf(r.geo, photo.w, photo.h, [0, 0, 1, 1]), ...inFrame(e))
  const toFrame = (x, y) => through(inverse(mapOf(r.geo, photo.w, photo.h, [0, 0, 1, 1])), x, y)
  /** How much larger one part of the photo's height is than one of the frame's. */
  const photoScale = () => { const a = toFrame(.5, .45), b = toFrame(.5, .55); return Math.hypot((a[0] - b[0]) * frame.w, (a[1] - b[1]) * frame.h) / .1 / frame.h }

  // ---- The pointer ----
  const brushOf = () => tool === 'local' && r.masks[mask]?.kind === 'brush' ? brush.size : tool === 'retouch' ? mend.size * 2 : tool === 'cut' && cutting.mode === 'brush' ? brush.size : tool === 'draw' ? pen.size : 0
  stage.addEventListener('pointermove', e => {
    const s = brushOf() * (tool === 'draw' ? 1 : photoScale()) * frame.h, b = stage.getBoundingClientRect()
    ringEl.hidden = !s
    if (s) Object.assign(ringEl.style, { width: Math.max(4, s) + 'px', height: Math.max(4, s) + 'px', left: e.clientX - b.left + 'px', top: e.clientY - b.top + 'px' })
  })
  stage.addEventListener('pointerleave', () => { ringEl.hidden = true })
  stage.addEventListener('dblclick', e => { if (r.layers[layer]?.kind === 'text' && ['text', 'layers'].includes(tool)) panel.querySelector('textarea')?.focus(); else if (!brushOf() && !cropping()) { const b = stage.getBoundingClientRect(); zoomTo(zoom > 1 ? 1 : 2.5, e.clientX - b.left, e.clientY - b.top) } })
  stage.addEventListener('pointerdown', e => {
    if (e.button === 1 || e.button === 2 || held) return move(e)
    if (e.button) return
    const [fx, fy] = inFrame(e), [x, y] = inPhoto(e)
    if (tool === 'local' && r.masks[mask]) return paintMask(e, x, y)
    if (tool === 'retouch') return paintMend(e, x, y)
    if (tool === 'cut') return paintCut(e, x, y)
    if (tool === 'draw') return paintPen(e, fx, fy)
    if (tool === 'text' || tool === 'layers') {
      const shape = frame.w / frame.h
      let hit = r.layers[layer] && hits(r.layers[layer], fx, fy, shape) ? layer : r.layers.findLastIndex(l => hits(l, fx, fy, shape))
      if (hit !== layer) { layer = hit; if (hit >= 0) show(['text', 'sticker'].includes(r.layers[hit].kind) && r.layers[hit].kind === 'text' ? 'text' : 'layers'); else show(tool); draw() }
      if (hit < 0) return move(e)
      const l = r.layers[hit], from = { x: l.x, y: l.y }, points = l.lines && copy(l.lines)
      return drag(e, m => {
        const [nx, ny] = inFrame(m)
        if (points) l.lines = points.map(s => ({ ...s, points: s.points.map((v, i) => v + (i % 2 ? ny - fy : nx - fx)) }))
        else { l.x = from.x + nx - fx; l.y = from.y + ny - fy; const c = r.geo.crop, mx = c[0] + c[2] / 2, my = c[1] + c[3] / 2; if (Math.abs(l.x - mx) < .008) l.x = mx; if (Math.abs(l.y - my) < .008) l.y = my }
        draw()
      }, kept)
    }
    if (tool === 'effects' && r.blur?.amount) return drag(e, m => { const c = r.geo.crop, [a, b] = inFrame(m); r.blur.x = clamp((a - c[0]) / c[2], 0, 1); r.blur.y = clamp((b - c[1]) / c[3], 0, 1); draw() }, kept)
    move(e)
  })
  stage.addEventListener('contextmenu', e => e.preventDefault())
  let held = false
  const move = e => { let [ax, ay] = [e.clientX, e.clientY]; drag(e, m => { px += m.clientX - ax; py += m.clientY - ay; [ax, ay] = [m.clientX, m.clientY]; draw() }) }

  // ---- Crop ----
  let ratio = 0
  const cropBox = h('div.crop', { hidden: true }, ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(n => h('i.' + n, { onpointerdown: e => pullCrop(e, n) })), h('b'), h('b'))
  cropBox.addEventListener('pointerdown', e => { if (e.target === cropBox || e.target.tagName === 'B') pullCrop(e, 'all') })
  over.append(cropBox)
  function drawCrop() {
    cropBox.hidden = !cropping()
    const c = r.geo.crop
    Object.assign(cropBox.style, { left: frame.left + c[0] * frame.w + 'px', top: frame.top + c[1] * frame.h + 'px', width: c[2] * frame.w + 'px', height: c[3] * frame.h + 'px' })
  }
  function pullCrop(e, side) {
    e.stopPropagation(); e.preventDefault()
    const [sx, sy] = inFrame(e), [x, y, w, g] = r.geo.crop, shape = ratio && ratio * frame.h / frame.w
    const m = v => {
      const [ax, ay] = inFrame(v), dx = ax - sx, dy = ay - sy
      if (side === 'all') { r.geo.crop = [clamp(x + dx, 0, 1 - w), clamp(y + dy, 0, 1 - g), w, g]; return draw() }
      let l = x, t = y, a = x + w, b = y + g
      if (side.includes('w')) l = clamp(x + dx, 0, a - .02)
      if (side.includes('e')) a = clamp(a + dx, l + .02, 1)
      if (side.includes('n') ) t = clamp(y + dy, 0, b - .02)
      if (side.includes('s')) b = clamp(b + dy, t + .02, 1)
      if (shape) {
        let nw = a - l, ng = b - t
        if (side === 'n' || side === 's') nw = ng * shape; else if (side === 'e' || side === 'w') ng = nw / shape; else if (nw / ng > shape) nw = ng * shape; else ng = nw / shape
        const f = Math.min(1, (side.includes('w') ? x + w : 1 - x) / nw, (side.includes('n') ? y + g : 1 - y) / ng)
        nw *= f; ng *= f
        if (side.includes('w')) l = x + w - nw; else { l = x; a = x + nw }
        if (side.includes('n')) t = y + g - ng; else { t = y; b = y + ng }
        a = l + nw; b = t + ng
      }
      r.geo.crop = [l, t, a - l, b - t]
      draw()
    }
    const u = () => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); kept() }
    addEventListener('pointermove', m); addEventListener('pointerup', u)
  }
  /** The largest area of this shape around the middle of the one there is. */
  function setRatio(v) {
    ratio = v === 'own' ? photo.w / photo.h * (r.geo.turn % 2 ? (photo.h / photo.w) ** 2 : 1) : v
    if (ratio) {
      const [W, H] = frameSize(r.geo, photo.w, photo.h), c = r.geo.crop, s = ratio * H / W, w = Math.min(1, s), g = w / s, mx = clamp(c[0] + c[2] / 2, w / 2, 1 - w / 2), my = clamp(c[1] + c[3] / 2, g / 2, 1 - g / 2)
      r.geo.crop = [mx - w / 2, my - g / 2, w, g]
    }
    kept()
  }
  function quarter(by) {
    const g = r.geo, [x, y, w, k] = g.crop
    // After a mirror the turn goes the other way round.
    g.turn = (g.turn + by + 4) % 4
    g.crop = by === 1 ? [1 - y - k, x, k, w] : [y, 1 - x - w, k, w]
    if (g.flipX !== g.flipY) [g.flipX, g.flipY] = [g.flipY, g.flipX]
    if (ratio) setRatio(1 / ratio); else kept()
  }

  // ---- Local changes ----
  let showMask = false
  const maskView = h('div.maskview')
  over.append(maskView)
  function drawMask() {
    maskView.replaceChildren()
    const m = tool === 'local' && r.masks[mask]
    if (!m || m.kind === 'brush') return
    const knob = (x, y, move) => { const [a, b] = toFrame(x, y); return h('i', { style: { left: frame.left + a * frame.w + 'px', top: frame.top + b * frame.h + 'px' }, onpointerdown: e => { e.stopPropagation(); e.preventDefault(); const f = v => { move(...inPhoto(v)); draw() }, u = () => { removeEventListener('pointermove', f); removeEventListener('pointerup', u); kept() }; addEventListener('pointermove', f); addEventListener('pointerup', u) } }) }
    if (m.kind === 'line') { const l = m.line; maskView.append(knob(l[0], l[1], (x, y) => { l[0] = x; l[1] = y }), knob(l[2], l[3], (x, y) => { l[2] = x; l[3] = y })) } else {
      const o = m.round, k = photo.h / photo.w, a = o.turn * Math.PI / 180
      maskView.append(knob(o.x, o.y, (x, y) => { o.x = x; o.y = y }),
        knob(o.x + Math.cos(a) * o.rx * k, o.y + Math.sin(a) * o.rx, (x, y) => { const dx = (x - o.x) / k, dy = y - o.y; o.rx = clamp(Math.hypot(dx, dy), .02, 3); o.turn = Math.atan2(dy, dx) * 180 / Math.PI }),
        knob(o.x - Math.sin(a) * o.ry * k, o.y + Math.cos(a) * o.ry, (x, y) => { o.ry = clamp(Math.hypot((x - o.x) / k, y - o.y), .02, 3) }))
    }
  }
  function paintMask(e, x, y) {
    const m = r.masks[mask]
    if (m.kind !== 'brush') return move(e)
    const s = { points: [x, y], size: brush.size, soft: brush.soft, erase: brush.erase || e.altKey }
    m.strokes.push(s)
    showMask = true
    drag(e, v => { const [a, b] = inPhoto(v); if (Math.hypot(a - s.points.at(-2), b - s.points.at(-1)) > .002) { s.points.push(round(a), round(b)); draw() } }, () => { showMask = false; kept() })
    draw()
  }
  const round = v => Math.round(v * 1e4) / 1e4

  // ---- Mending ----
  function paintMend(e, x, y) {
    if (e.altKey && mend.kind === 'clone') { mend.from = [x, y]; mend.off = null; return toast(t('cloneSet'), null, null, 1500) }
    if (mend.kind === 'clone' && !mend.from) return toast(t('cloneFirst'))
    const base = photo.at(1400), w = photo.w, g = photo.h, size = mend.size, spots = []
    if (mend.kind === 'clone') mend.off ||= [mend.from[0] - x, mend.from[1] - y]
    const put = (a, b) => {
      const s = { kind: mend.kind, x: round(a), y: round(b), r: size }
      if (mend.kind === 'clone') [s.dx, s.dy] = mend.off
      else if (mend.kind === 'heal') [s.dx, s.dy] = findSource(photo.mended?.canvas.width === base.width ? photo.mended.canvas : base, a, b, size, spots)
      spots.push(s); r.spots.push(s)
    }
    const line = [x, y]
    put(x, y); draw()
    if (mend.kind === 'eye') { kept(); return show('retouch') }
    drag(e, v => { const [a, b] = inPhoto(v), d = Math.hypot((a - line[0]) * w / g, b - line[1]); if (d < size * .7) return; const n = Math.ceil(d / (size * .7)); for (let i = 1; i <= n; i++) put(line[0] + (a - line[0]) * i / n, line[1] + (b - line[1]) * i / n); line[0] = a; line[1] = b; draw() }, () => { kept(); show('retouch') })
  }

  // ---- Cutting out ----
  function paintCut(e, x, y) {
    r.cut ||= { steps: [], soft: 20, ground: 'none', color: '#ffffff', blur: 60 }
    if (cutting.mode !== 'brush') { r.cut.steps.push({ kind: 'magic', x: round(x), y: round(y), tolerance: cutting.tolerance, back: e.altKey }); kept(); return show('cut') }
    const s = { kind: 'brush', points: [x, y], size: brush.size, soft: brush.soft, erase: !(cutting.back || e.altKey) }
    r.cut.steps.push(s)
    drag(e, v => { s.points.push(...inPhoto(v).map(round)); draw() }, () => { kept(); show('cut') })
    draw()
  }

  // ---- Drawing ----
  function paintPen(e, x, y) {
    if (pen.pen === 'eraser') return drag(e, v => { const [a, b] = inFrame(v); for (const l of r.layers) if (l.kind === 'draw') l.lines = l.lines.filter(s => !hits({ kind: 'draw', lines: [s] }, a, b, frame.w / frame.h)); draw() }, () => { r.layers = r.layers.filter(l => l.kind !== 'draw' || l.lines.length); kept() })
    let l = r.layers.at(-1)
    if (l?.kind !== 'draw') { l = { kind: 'draw', lines: [], alpha: 100 }; r.layers.push(l) }
    const s = { ...pen, points: [round(x), round(y)] }
    l.lines.push(s)
    drag(e, v => { const [a, b] = inFrame(v); if (e.shiftKey) s.points.splice(2, 2, round(a), round(b)); else if (Math.hypot((a - s.points.at(-2)) * frame.w, (b - s.points.at(-1)) * frame.h) > 2) s.points.push(round(a), round(b)); draw() }, kept)
    draw()
  }

  // ---- Layers ----
  const centre = () => { const c = r.geo.crop; return { x: c[0] + c[2] / 2, y: c[1] + c[3] / 2, turn: 0, alpha: 100 } }
  function add(l, then = 'layers') { r.layers.push({ ...centre(), ...l }); layer = r.layers.length - 1; photo.ready(r).then(draw); kept(); show(then) }
  const addText = style => add({ kind: 'text', text: t('yourText'), font: 'Anuphan', size: .09 * r.geo.crop[3], bold: false, align: 'center', ...style }, 'text')
  async function addPicture(path) {
    const i = pictureOf(path)
    try { await i.decode() } catch { return toast(t('cannotShow', endOf(path).toUpperCase())) }
    const g = .45 * r.geo.crop[3]
    add({ kind: 'picture', path, w: g * i.naturalWidth / i.naturalHeight, h: g })
  }
  const removeLayer = () => { r.layers.splice(layer, 1); layer = -1; kept(); show(tool) }
  const twin = () => { const l = copy(r.layers[layer]); if (l.x) { l.x += .03; l.y += .03 } r.layers.splice(layer + 1, 0, l); layer++; kept(); show(tool) }
  const layerName = l => l.kind === 'text' ? l.text.split('\n')[0] || t('text') : l.kind === 'sticker' ? l.text : t(l.kind === 'shape' ? 'shape_' + l.shape : l.kind === 'picture' ? 'picture' : l.kind === 'hide' ? 'hideArea' : 'drawing')
  function layerList() {
    if (!r.layers.length) return []
    return [h('h3', t('layers')), h('div', { style: 'display:grid;gap:4px' }, r.layers.map((l, i) => h('button.layer', { 'aria-pressed': String(i === layer), onclick: () => { layer = i; draw(); show(l.kind === 'text' ? 'text' : 'layers') } }, icon({ text: 'type', sticker: 'smile', shape: 'shapes', picture: 'image', hide: 'eye-off', draw: 'pencil' }[l.kind], 16), h('span', layerName(l)))).reverse())]
  }
  function layerTools() {
    const l = r.layers[layer], to = by => { const n = layer + by; if (n < 0 || n >= r.layers.length) return; r.layers.splice(n, 0, r.layers.splice(layer, 1)[0]); layer = n; kept(); show(tool) }
    return h('div.row', button('copy', t('duplicate'), twin, { only: true, key: 'Ctrl+D' }), button('arrow-up', t('forward'), () => to(1), { only: true }), button('arrow-down', t('backward'), () => to(-1), { only: true }), button('flip-vertical-2', t('mirror'), () => { l.flip = !l.flip; kept() }, { only: true }), h('span.grow'), button('trash-2', t('deleteLayer'), removeLayer, { only: true, key: 'Delete' }))
  }
  const live = (l, k) => ({ input: v => { l[k] = v; draw() }, change: kept })

  // ---- Panels ----
  let histogram = null
  const part = (key, ic, open, ...content) => { const d = h('details', { open: open ?? state.settings['open_' + key], ontoggle: () => saveSettings({ ['open_' + key]: d.open }) }, h('summary', icon(ic, 18), t(key)), h('div', content)); return d }
  const head = (text, ...more) => h('h2', text, h('span.row', more))
  const panels = {
    crop() {
      const g = r.geo, one = (k, text, m) => slider(text, g[k], { min: -m, max: m, step: k === 'angle' ? .1 : 1, show: v => k === 'angle' ? v.toFixed(1) + '°' : v, input: v => { g[k] = v; draw() }, change: kept })
      return [head(t('crop'), button('rotate-ccw', t('reset'), () => { r.geo = fresh().geo; ratio = 0; kept(); show('crop') }, { only: true })),
        h('div.grid.two', button('rotate-ccw-square', t('turnLeft'), () => quarter(-1)), button('rotate-cw-square', t('turnRight'), () => quarter(1)), button('flip-vertical-2', t('mirrorX'), () => { g.flipX = !g.flipX; g.crop[0] = 1 - g.crop[0] - g.crop[2]; kept() }), button('flip-horizontal-2', t('mirrorY'), () => { g.flipY = !g.flipY; g.crop[1] = 1 - g.crop[1] - g.crop[3]; kept() })),
        h('h3', t('ratio')), h('div.chips', [[0, t('free')], ['own', t('original')], [1, '1:1'], [4 / 5, '4:5'], [5 / 4, '5:4'], [3 / 4, '3:4'], [4 / 3, '4:3'], [2 / 3, '2:3'], [3 / 2, '3:2'], [9 / 16, '9:16'], [16 / 9, '16:9'], [21 / 9, '21:9'], [851 / 315, t('cover')], [3.5 / 4.5, t('idPhoto')]].map(([v, text]) => h('button.chip', { 'aria-pressed': String(v === ratio), onclick: e => { panel.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(c === e.currentTarget))); setRatio(v) } }, text))),
        one('angle', t('straighten'), 45), one('tiltY', t('tiltY'), 100), one('tiltX', t('tiltX'), 100)]
    },
    adjust() {
      const canvas = h('canvas.histo', { width: 268, height: 70 })
      histogram = () => { clearTimeout(histogram.wait); histogram.wait = setTimeout(() => drawHistogram(canvas), 60) }
      histogram()
      const a = r.adj, s = names => adjusters(names, a, change, kept)
      return [head(t('adjust'), button('wand-sparkles', t('auto'), () => { Object.assign(a, FLAT, automatic(photo)); kept(); show('adjust') })), canvas,
        part('lights', 'sun', state.settings.open_lights ?? true, s(LIGHT)), part('colour', 'palette', state.settings.open_colour ?? true, s(COLOUR)), part('detail', 'aperture', undefined, s(DETAIL)),
        part('curves', 'spline', undefined, curveEditor()), part('mixer', 'pipette', undefined, mixer()), part('split', 'contrast', undefined, split()), presets()]
    },
    looks() {
      looksDrawn = false
      r.look ||= { id: 'none', amount: 100 }
      const cubes = state.start.presets?.cubes || []
      const one = (id, name) => { const c = h('canvas', { width: 90, height: 90 }); c.look = id; return h('button', { 'aria-pressed': String(r.look.id === id), onclick: e => { r.look = { id, amount: r.look.amount || 100 }; panel.querySelectorAll('.looks button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); kept() }, oncontextmenu: e => { if (!id.startsWith('cube:')) return; e.preventDefault(); menu(e, [{ ic: 'trash-2', text: t('delete'), danger: true, run: () => { savePresets({ cubes: cubes.filter(c => 'cube:' + c.id !== id) }); if (r.look.id === id) r.look = null; kept(); show('looks') } }]) } }, c, name) }
      return [head(t('looks'), button('file-plus-2', t('addCube'), addCube, { only: true })), slider(t('strength'), r.look.amount, { min: 0, max: 100, usual: 100, ...live(r.look, 'amount'), input: v => { r.look.amount = v; draw() } }), h('div.looks', looks.map(id => one(id, t('look_' + id))), cubes.map(c => one('cube:' + c.id, c.name)))]
    },
    effects() {
      r.blur ||= { kind: 'round', amount: 0, x: .5, y: .5, size: .25, turn: 0 }
      const b = r.blur, s = (o, k, text, more) => slider(text, o[k], { ...live(o, k), ...more })
      return [head(t('effects')), s(r, 'vignette', t('vignette')), s(r, 'grain', t('grain'), { min: 0 }), adjusters(['fade'], r.adj, change, kept),
        h('h3', t('focusBlur')), choice([['round', t('round')], ['line', t('stripe')]], b.kind, v => { b.kind = v; kept() }), s(b, 'amount', t('strength'), { min: 0 }), s(b, 'size', t('sharpArea'), { min: .05, max: .8, step: .01, usual: .25, show: v => Math.round(v * 100) }), s(b, 'turn', t('angle'), { min: -90, max: 90, show: v => v + '°' }), h('p.hint', t('focusHint'))]
    },
    local() {
      const add = kind => { r.masks.push({ kind, adj: { ...FLAT, exposure: 20 }, ...kind === 'brush' ? { strokes: [] } : kind === 'line' ? { line: [.5, 0, .5, .5] } : { round: { x: .5, y: .5, rx: .3, ry: .3, turn: 0, soft: 60 } } }); mask = r.masks.length - 1; kept(); show('local') }
      const m = r.masks[mask]
      const ready = { smoothSkin: { texture: -55, clarity: -18, denoise: 55, exposure: 4 }, brighter: { exposure: 24, shadows: 15 }, darker: { exposure: -26 }, whiteTeeth: { exposure: 12, saturation: -45, temp: -12 }, brightEyes: { exposure: 16, clarity: 25, contrast: 12, saturation: 12 }, blueSky: { temp: -24, saturation: 22, highlights: -30, dehaze: 18 } }
      return [head(t('local')), h('div.grid.two', button('brush', t('brush'), () => add('brush')), button('blend', t('gradient'), () => add('line')), button('circle-dashed', t('circle'), () => add('round'))), r.masks.length === 0 && h('p.hint', t('localHint')),
        r.masks.length > 0 && h('div', { style: 'display:grid;gap:4px' }, r.masks.map((x, i) => h('button.layer', { 'aria-pressed': String(i === mask), onclick: () => { mask = i; draw(); show('local') } }, icon({ brush: 'brush', line: 'blend', round: 'circle-dashed' }[x.kind], 16), h('span', `${t({ brush: 'brush', line: 'gradient', round: 'circle' }[x.kind])} ${i + 1}`), i === mask && h('span', { style: 'flex:none', onclick: e => { e.stopPropagation(); r.masks.splice(i, 1); mask = -1; kept(); show('local') }, title: t('delete') }, icon('trash-2', 16))))),
        m && [m.kind === 'brush' && brushSettings(), m.kind === 'round' && slider(t('softness'), m.round.soft, { min: 1, max: 100, usual: 60, ...live(m.round, 'soft') }), toggle(t('invert'), m.invert, v => { m.invert = v; kept() }), toggle(t('showArea'), showMask, v => { showMask = v; draw() }),
          h('div.chips', Object.entries(ready).map(([k, v]) => h('button.chip', { onclick: () => { m.adj = { ...FLAT, ...v }; kept(); show('local') } }, t(k)))), adjusters([...LIGHT, ...COLOUR, ...DETAIL], m.adj, change, kept)]]
    },
    retouch() {
      return [head(t('retouch')), choice([['heal', t('heal')], ['clone', t('clone')], ['eye', t('redEye')]], mend.kind, v => { mend.kind = v; show('retouch') }), h('p.hint', t({ heal: 'healHint', clone: 'cloneHint', eye: 'eyeHint' }[mend.kind])),
        slider(t('brushSize'), Math.round(mend.size * 500), { min: 2, max: 90, usual: 20, input: v => { mend.size = v / 500 } }), r.spots.length > 0 && button('rotate-ccw', t('removeMends', r.spots.length), () => { r.spots = []; kept(); show('retouch') })]
    },
    cut() {
      const c = r.cut, add = s => { r.cut ||= { steps: [], soft: 20, ground: 'none', color: '#ffffff', blur: 60 }; r.cut.steps.push(s); kept(); show('cut') }
      return [head(t('cutout'), c?.steps.length > 0 && button('rotate-ccw', t('reset'), () => { r.cut = null; kept(); show('cut') }, { only: true })), button('wand-sparkles', t('cutAuto'), () => add({ kind: 'edges', tolerance: cutting.tolerance }), { cls: 'main' }),
        choice([['magic', t('sameColour')], ['brush', t('brush')]], cutting.mode === 'brush' ? 'brush' : 'magic', v => { cutting.mode = v; show('cut') }),
        cutting.mode === 'brush' ? [choice([[false, t('erase')], [true, t('bringBack')]], cutting.back, v => { cutting.back = v }), brushSettings(true)] : [slider(t('tolerance'), cutting.tolerance, { min: 1, max: 100, usual: 30, input: v => { cutting.tolerance = v; const last = c?.steps.at(-1); if (last?.tolerance) { last.tolerance = v; draw() } }, change: () => c && kept() }), h('p.hint', t('cutHint'))],
        c?.steps.length > 0 && [slider(t('softEdge'), c.soft, { min: 0, max: 100, usual: 20, ...live(c, 'soft') }), button('contrast', t('invert'), () => add({ kind: 'invert' })), h('h3', t('background')), choice([['none', t('clear_')], ['color', t('colour')], ['blur', t('blurred')]], c.ground, v => { c.ground = v; kept(); show('cut') }),
          c.ground === 'color' && colourPick(c.color, v => { c.color = v; kept() }), c.ground === 'blur' && slider(t('strength'), c.blur ?? 60, { min: 10, max: 100, usual: 60, ...live(c, 'blur') })]]
    },
    text() {
      const l = r.layers[layer]
      const styles = h('div.grid', textStyles.map(s => { const c = h('canvas', { width: 120, height: 90 }); const x = c.getContext('2d'); x.fillStyle = '#7d8bb5'; x.fillRect(0, 0, 120, 90); document.fonts.load('400 40px Anuphan', 'กA').then(() => drawLayer(x, { kind: 'text', text: 'กข', font: 'Anuphan', size: .5, x: .5, y: .5, ...s }, (a, b) => [a * 120, b * 90], 90)); return h('button', { style: 'padding:0;overflow:hidden', 'aria-label': t('style'), onclick: () => { if (l?.kind === 'text') { for (const k of ['stroke', 'strokeColor', 'back', 'round', 'shadow', 'glow', 'bold']) delete l[k]; Object.assign(l, s); kept(); show('text') } else addText(s) } }, h('div', { style: 'display:contents' }, Object.assign(c, { style: 'width:100%;display:block' }))) }))
      if (l?.kind !== 'text') return [head(t('text')), button('plus', t('addText'), () => addText(textStyles[0]), { cls: 'main' }), styles, layerList()]
      return [head(t('text'), button('plus', t('addText'), () => addText(textStyles[0]), { only: true })), textSettings(l, draw, kept, () => show('text')), h('h3', t('style')), styles, layerTools(), layerList()]
    },
    draw() {
      return [head(t('draw')), choice([['pen', t('pen')], ['marker', t('marker')], ['glow', t('glow')], ['eraser', t('eraser')]], pen.pen, v => { pen.pen = v; if (v === 'marker' && pen.size < .02) { pen.size = .03; show('draw') } }), slider(t('brushSize'), Math.round(pen.size * 1000), { min: 1, max: 120, usual: 8, input: v => { pen.size = v / 1000 } }), pen.pen !== 'eraser' && colourPick(pen.color, v => { pen.color = v }), h('p.hint', t('drawHint'))]
    },
    layers() {
      const l = r.layers[layer]
      return [head(t('stickers')), l && [layerSettings(l), layerTools()], h('h3', t('hideArea')), h('div.grid.two', [['pixel', 'grid-2x2', 'pixels'], ['blur', 'droplets', 'blurred'], ['black', 'square', 'solid']].map(([style, ic, text]) => button(ic, t(text), () => add({ kind: 'hide', style, w: .3, h: .16, block: 40 })))),
        h('h3', t('shapes')), h('div.grid', shapes.map(s => { const c = h('canvas', { width: 80, height: 60, style: 'width:56px' }), dark = getComputedStyle(el).color; drawLayer(c.getContext('2d'), { kind: 'shape', shape: s, x: .5, y: .5, w: .9, h: ['line'].includes(s) ? .1 : .7, line: .06, color: dark }, (a, b) => [a * 80, b * 60], 60); return h('button', { title: t('shape_' + s), 'aria-label': t('shape_' + s), onclick: () => add({ kind: 'shape', shape: s, w: .35, h: s === 'line' ? .04 : s === 'arrow' ? .16 : .25, line: .01, color: '#ff3e4d', fill: null }) }, c) })),
        button('image-plus', t('addPicture'), safely(async () => { const p = await api('choose', { kind: 'files', title: t('addPicture') }); if (p[0]) addPicture(p[0]) })), h('h3', t('emoji')), h('div.grid', stickerList.map(s => h('button', { onclick: () => add({ kind: 'sticker', text: s, size: .18 * r.geo.crop[3] }) }, s))), layerList()]
    },
    frame() {
      const f = r.frame, set = v => { r.frame = v; kept(); show('frame') }
      return [head(t('frame')), h('div.chips', [['', t('none'), null], ['line', t('plainFrame'), { kind: 'line', size: 25, color: '#ffffff', round: 0 }], ['instant', t('instant'), { kind: 'instant', size: 22, color: '#fdfcf8', round: 0 }], ['round', t('roundCorners'), { kind: 'line', size: 0, color: '#ffffff', round: 20, clear: true }]].map(([k, text, v]) => h('button.chip', { 'aria-pressed': String(k === (f ? f.clear ? 'round' : f.kind : '')), onclick: () => set(v) }, text))),
        f && [slider(t('width'), f.size, { min: 0, max: 100, usual: 25, ...live(f, 'size') }), slider(t('corners'), f.round, { min: 0, max: 100, ...live(f, 'round') }), toggle(t('clearFrame'), f.clear, v => { f.clear = v; kept(); show('frame') }), !f.clear && colourPick(f.color, v => { f.color = v; kept() })]]
    },
  }
  const brushSettings = plain => [slider(t('brushSize'), Math.round(brush.size * 500), { min: 1, max: 250, usual: 30, input: v => { brush.size = v / 500 } }), slider(t('softness'), brush.soft, { min: 1, max: 100, usual: 60, input: v => { brush.soft = v } }), !plain && choice([[false, t('paint')], [true, t('erase')]], brush.erase, v => { brush.erase = v })]
  function layerSettings(l) {
    const s = (k, text, more) => slider(text, l[k] ?? more?.usual ?? 0, { ...live(l, k), ...more })
    if (l.kind === 'draw') return s('alpha', t('opacity'), { min: 5, max: 100, usual: 100 })
    if (l.kind === 'hide') return [l.style !== 'black' && s('block', t('strength'), { min: 12, max: 160, usual: 40 }), toggle(t('round'), l.round, v => { l.round = v ? 1 : 0; kept() })]
    return [l.kind === 'shape' && [h('h3', t('line')), s('line', t('thickness'), { min: 0, max: .08, step: .002, usual: .01, show: v => Math.round(v * 500) }), colourPick(l.color, v => { l.color = v; kept() }), !['line', 'arrow', 'check'].includes(l.shape) && [h('h3', t('fill')), colourPick(l.fill, v => { l.fill = v; kept() }, true)]],
      l.kind === 'picture' && s('round', t('corners'), { min: 0, max: 100 }), ['picture', 'shape'].includes(l.kind) && field(t('blend'), select(['normal', 'multiply', 'screen', 'overlay', 'soft', 'add'].map(b => [b, t('blend_' + b)]), l.blend || 'normal', v => { l.blend = v; kept() })), s('alpha', t('opacity'), { min: 5, max: 100, usual: 100 })]
  }
  function curveEditor() {
    let k = 'all'
    const c = r.curve ||= { all: null, r: null, g: null, b: null }, box = h('canvas.curve', { width: 270, height: 270, tabIndex: 0 }), points = () => c[k] ||= [[0, 0], [1, 1]]
    let held = -1
    const paint = () => {
      const x = box.getContext('2d'), s = getComputedStyle(document.documentElement), S = 270
      x.clearRect(0, 0, S, S); x.strokeStyle = s.getPropertyValue('--line'); x.beginPath()
      for (const i of [.25, .5, .75]) { x.moveTo(i * S, 0); x.lineTo(i * S, S); x.moveTo(0, i * S); x.lineTo(S, i * S) } x.moveTo(0, S); x.lineTo(S, 0); x.stroke()
      const f = curveAt(points())
      x.strokeStyle = x.fillStyle = { all: s.getPropertyValue('--ink'), r: '#e5383b', g: '#2fa84a', b: '#3a7be0' }[k]; x.lineWidth = 2; x.beginPath()
      for (let i = 0; i <= S; i += 2) x.lineTo(i, S - f(i / S) * S)
      x.stroke()
      points().forEach(([a, b]) => { x.beginPath(); x.arc(a * S, S - b * S, 5, 0, 7); x.fill() })
    }
    const at = e => { const b = box.getBoundingClientRect(); return [clamp((e.clientX - b.left) / b.width, 0, 1), clamp(1 - (e.clientY - b.top) / b.height, 0, 1)] }
    box.addEventListener('pointerdown', e => {
      const [x, y] = at(e), p = points()
      held = p.findIndex(q => Math.hypot(q[0] - x, q[1] - y) < .06)
      if (held < 0) { p.push([x, y]); p.sort((a, b) => a[0] - b[0]); held = p.findIndex(q => q[0] === x) }
      drag(e, m => { const [a, b] = at(m), last = p.length - 1; p[held] = [held === 0 ? Math.min(a, p[1][0] - .01) : held === last ? Math.max(a, p[last - 1][0] + .01) : clamp(a, p[held - 1][0] + .01, p[held + 1][0] - .01), b]; paint(); draw() }, kept)
      paint(); draw()
    })
    box.addEventListener('dblclick', e => { const [x, y] = at(e), p = points(), i = p.findIndex(q => Math.hypot(q[0] - x, q[1] - y) < .06); if (i > 0 && i < p.length - 1) { p.splice(i, 1); paint(); kept() } })
    paint()
    return [choice([['all', 'RGB'], ['r', t('red')], ['g', t('green')], ['b', t('blue')]], k, v => { k = v; paint() }), box, h('div.row', h('span.hint.grow', t('curveHint')), button('rotate-ccw', t('reset'), () => { c[k] = null; paint(); kept() }, { only: true }))]
  }
  function mixer() {
    let n = 0
    const m = r.mixer ||= Array.from({ length: 8 }, () => [0, 0, 0]), box = h('div', { style: 'display:grid;gap:.7rem' })
    const fill = () => box.replaceChildren(...['hue', 'saturation', 'lightness'].map((k, i) => slider(t(k), m[n][i], { input: v => { m[n][i] = v; draw() }, change: kept })))
    fill()
    return [h('div.hues', { role: 'radiogroup' }, HUES.map((c, i) => h('button', { role: 'radio', 'aria-checked': String(i === n), 'aria-label': `${t('colour')} ${i + 1}`, style: { '--c': c }, onclick: e => { n = i; [...e.currentTarget.parentElement.children].forEach((b, j) => b.setAttribute('aria-checked', String(i === j))); fill() } }))), box]
  }
  function split() {
    const s = r.split ||= { shade: 0, shadeHue: 220, light: 0, lightHue: 45 }, rainbow = 'linear-gradient(90deg,red,#ff0,#0f0,#0ff,#00f,#f0f,red)'
    const one = (a, text, more) => slider(text, s[a], { min: 0, ...live(s, a), ...more })
    return [h('h3', t('shadows')), one('shadeHue', t('hue'), { max: 360, usual: 220, track: rainbow }), one('shade', t('strength')), h('h3', t('highlights')), one('lightHue', t('hue'), { max: 360, usual: 45, track: rainbow }), one('light', t('strength'))]
  }
  const savePresets = c => { state.start.presets = { ...state.start.presets, ...c }; return api('presets', state.start.presets) }
  const mood = () => copy({ adj: r.adj, curve: r.curve, mixer: r.mixer, split: r.split, look: r.look, vignette: r.vignette, grain: r.grain })
  const wear = m => { Object.assign(r, copy(m)); r.adj = { ...FLAT, ...m.adj }; kept(); show(tool) }
  function presets() {
    const own = state.start.presets?.own || []
    return part('presets', 'bookmark', undefined, h('div.chips', own.map((p, i) => h('button.chip', { onclick: () => wear(p.mood), oncontextmenu: e => { e.preventDefault(); menu(e, [{ ic: 'trash-2', text: t('delete'), danger: true, run: () => savePresets({ own: own.filter((_, j) => j !== i) }).then(() => show('adjust')) }]) } }, p.name))),
      button('bookmark-plus', t('savePreset'), async () => { const name = await askText(t('savePreset'), '', t('save')); if (name) { await savePresets({ own: [...own, { name, mood: mood() }] }); show('adjust') } }))
  }
  const addCube = safely(async () => {
    const [path] = await api('choose', { kind: 'files', title: t('addCube'), filters: [{ name: '.cube', ends: ['cube'] }] })
    if (!path) return
    const table = readCube(await api('read-text', { path })), id = Date.now().toString(36)
    let text = ''
    for (let i = 0; i < table.length; i += 8192) text += String.fromCharCode(...table.subarray(i, i + 8192))
    await savePresets({ cubes: [...state.start.presets?.cubes || [], { id, name: nameOf(path).replace(/\.cube$/i, ''), data: btoa(text) }] })
    r.look = { id: 'cube:' + id, amount: 100 }
    kept(); show('looks')
  })
  /** Small pictures of all looks, a few at a time. */
  async function drawLooks() {
    const c = [...panel.querySelectorAll('.looks canvas')], [w, g] = outputSize(r, photo.w, photo.h), f = 180 / Math.min(w, g), cw = Math.round(w * f), ch = Math.round(g * f)
    for (const x of c) {
      if (!x.isConnected) return
      const out = photo.paint({ ...r, look: { id: x.look, amount: 100 }, masks: [], grain: 0 }, cw, ch, 1400)
      const y = x.getContext('2d')
      y.drawImage(out, (cw - 180) / 2, (ch - 180) / 2, 180, 180, 0, 0, 90, 90)
      if (c.indexOf(x) % 6 === 5) await new Promise(requestAnimationFrame)
    }
    draw()
  }
  function drawHistogram(c) {
    if (!c.isConnected) return
    const { n } = count(canvas), x = c.getContext('2d'), top = Math.max(...[0, 1, 2].map(k => [...n[k].slice(2, 254)].sort((a, b) => b - a)[6] || 1))
    x.clearRect(0, 0, 268, 70)
    x.globalCompositeOperation = document.documentElement.dataset.theme === 'dark' ? 'screen' : 'multiply'
    ;['#e5383b', '#2fa84a', '#3a7be0'].forEach((color, k) => { x.fillStyle = color; x.globalAlpha = .75; x.beginPath(); x.moveTo(0, 70); for (let i = 0; i < 256; i++) x.lineTo(i / 255 * 268, 70 - Math.min(1, n[k][i] / top) * 66); x.lineTo(268, 70); x.fill() })
    x.globalAlpha = 1
  }

  const toolList = [['crop', 'crop', 'crop'], ['adjust', 'sliders-horizontal', 'adjust'], ['looks', 'swatch-book', 'looks'], ['effects', 'sparkles', 'effects'], ['local', 'brush', 'local'], ['retouch', 'bandage', 'retouch'], ['cut', 'scissors', 'cutout'], ['text', 'type', 'text'], ['draw', 'pencil', 'draw'], ['layers', 'smile', 'stickers'], ['frame', 'frame', 'frame']]
  function show(name) {
    const at = panel.scrollTop, again = name === tool
    if (cropping() !== (name === 'crop')) { zoom = 1; px = py = 0 }
    tool = name
    histogram = null
    ringEl.hidden = true
    stage.dataset.tool = name
    rail.replaceChildren(...toolList.map(([id, ic, text]) => h('button', { 'aria-pressed': String(id === name), onclick: () => { if (id !== 'text' && id !== 'layers') layer = -1; show(id) } }, icon(ic, 22), t(text))))
    panel.replaceChildren(...panels[name]().flat(4).filter(Boolean))
    panel.scrollTop = again ? at : 0
    draw()
  }

  // ---- Saving ----
  const alpha = () => !!(r.cut?.steps.length && r.cut.ground === 'none') || !!r.frame?.clear
  async function full() {
    await photo.ready(r)
    const most = photo.painter.most, f = Math.min(1, most / Math.max(photo.w, photo.h)), [w, g] = outputSize(r, photo.w, photo.h)
    return photo.finish(r, Math.max(1, Math.round(w * f)), Math.max(1, Math.round(g * f)), Infinity)
  }
  async function save() {
    if (busy) return false
    if (!canWrite(endOf(item.path)) || (alpha() && !/png|webp|tiff?/.test(endOf(item.path)))) return saveCopy()
    busy = true
    const note = toast(t('savingNow'), null, null, 0)
    try {
      await writeCanvas(await full(), item.path, { source: item.path, replace: true, recipe: r, quality: Math.max(state.settings.quality || 92, 92) })
      dirty = false
      const now = await api('recipe', { path: item.path })
      note.close(); toast(t('savedOver'), t('undoAll'), restore, 8000)
      saved(item.path)
      api('scan')
      return !!now
    } catch (e) { note.close(); failed(e); return false } finally { busy = false; photo.key = null; draw() }
  }
  let busy = false
  async function saveCopy() {
    const done = await saveAs(item.path, outputSize(r, photo.w, photo.h), full, { alpha: alpha(), source: item.path })
    photo.key = null
    draw()
    if (!done) return false
    dirty = false
    toast(t('saved', nameOf(done.path)), t('reveal'), () => api('reveal', { path: done.path }))
    saved(done.path)
    api('scan')
    return true
  }
  const restore = safely(async () => { await api('restore', { path: item.path }); toast(t('restored')); saved(item.path); api('scan'); drop(page) })
  const more = () => [
    { ic: 'clipboard-list', text: t('copyEdits'), run: () => { openPhoto.edits = mood(); toast(t('editsCopied')) } }, { ic: 'clipboard-paste', text: t('pasteEdits'), off: !openPhoto.edits, run: () => wear(openPhoto.edits) }, { sep: true },
    { ic: 'history', text: t('toOriginal'), off: source === item.path, run: async () => { if (await ask(t('toOriginal'), t('toOriginalText'), t('toOriginal'))) restore() } }]
  async function leave() {
    if (!dirty || !ready) return true
    const a = await dialog(close => [h('h2', t('unsaved')), h('p', t('unsavedText')), h('div.row.end.wrap', h('button', { onclick: () => close('no') }, t('dontSave')), h('button', { onclick: () => close() }, t('cancel')), h('button.main', { onclick: () => close('yes') }, t('save')))])
    return a === 'no' ? true : a === 'yes' ? save() : false
  }
  function keys(k) {
    const l = r.layers[layer], nudge = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k.replace('Shift+', '')]
    if (nudge && l?.x !== undefined) { const s = k.startsWith('Shift') ? .02 : .002; l.x += nudge[0] * s; l.y += nudge[1] * s; kept(); return true }
    switch (k) {
      case 'Ctrl+Z': past.go(-1); return true
      case 'Ctrl+Y': case 'Ctrl+Shift+Z': past.go(1); return true
      case 'Ctrl+S': save(); return true
      case 'Ctrl+Shift+S': saveCopy(); return true
      case 'Ctrl+C': el.querySelector('.top button:nth-of-type(5)').click(); return true
      case 'Ctrl+D': if (l) twin(); return true
      case 'Delete': case 'Backspace': if (l) removeLayer(); return true
      case 'Escape': if (layer >= 0) { layer = -1; show(tool); return true } leave().then(ok => ok && drop(page)); return true
      case '\\': bare = !bare; draw(); return true
      case '[': case ']': { const f = k === ']' ? 1.2 : 1 / 1.2; brush.size = clamp(brush.size * f, .002, .5); mend.size = clamp(mend.size * f, .004, .18); pen.size = clamp(pen.size * f, .001, .12); show(tool); return true }
      case 'Ctrl++': case 'Ctrl+=': zoomTo(zoom * 1.4); return true
      case 'Ctrl+-': zoomTo(zoom / 1.4); return true
      case 'Ctrl+0': zoomTo(1); return true
      case 'C': show('crop'); return true
      case 'T': show('text'); return true
      case 'B': show('draw'); return true
    }
  }
  show(tool)
  // For the tests of the app.
  openPhoto.now = { get recipe() { return r }, set recipe(v) { r = readRecipe(v); photo.ready(r).then(kept) }, show, photo, full, canvas }
  return page
}
/** The settings of a text, for photos and films. */
export function textSettings(l, draw, kept, again) {
  const s = (k, text, more) => slider(text, l[k] ?? 0, { input: v => { l[k] = v; draw() }, change: kept, ...more })
  const area = h('textarea', { rows: 3, value: l.text, 'aria-label': t('text'), oninput: () => { l.text = area.value; draw() }, onchange: kept, onfocus: () => { if (area.value === t('yourText')) area.select() } })
  const press = (ic, text, k) => h('button.only', { title: text, 'aria-label': text, 'aria-pressed': String(!!l[k]), class: '', onclick: e => { l[k] = !l[k]; e.currentTarget.classList.toggle('liked', l[k]); document.fonts.load(`${l.italic ? 'italic ' : ''}${l.bold ? 700 : 400} 40px "${l.font}"`, l.text).then(kept) } }, icon(ic))
  const b = press('bold', t('bold'), 'bold'), i = press('italic', t('italic'), 'italic')
  b.className = 'only' + (l.bold ? ' liked' : ''); i.className = 'only' + (l.italic ? ' liked' : '')
  return [area, h('div.row', select([...new Set([...fonts, l.font || 'Anuphan'])].map(f => [f, f]), l.font, v => { l.font = v; document.fonts.load(`40px "${v}"`, l.text).then(kept) }, { 'aria-label': t('font'), style: 'flex:1' }), b, i, button('text-cursor-input', t('otherFont'), async () => { const f = await askText(t('otherFont'), l.font); if (f) { l.font = f.replace(/["\\]/g, ''); kept(); again() } }, { only: true })),
    choice([['left', t('left'), 'text-align-start'], ['center', t('middle'), 'text-align-center'], ['right', t('right'), 'text-align-end']], l.align || 'center', v => { l.align = v; kept() }), colourPick(l.color, v => { l.color = v; kept() }),
    s('size', t('size'), { min: .01, max: .6, step: .002, usual: .09, show: v => Math.round(v * 1000) }), s('stroke', t('outline'), { min: 0, max: 40 }), l.stroke > 0 && colourPick(l.strokeColor || '#000000', v => { l.strokeColor = v; kept() }), s('shadow', t('shadow'), { min: 0, max: 100 }), s('space', t('spacing'), { min: -10, max: 60 }),
    h('h3', t('textGround')), colourPick(l.back, v => { l.back = v; l.round ??= 30; kept(); again() }, true), l.back && s('round', t('corners'), { min: 0, max: 100 })]
}
