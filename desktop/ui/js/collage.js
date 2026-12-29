// Several photos on one page.
import { api, button, clamp, clock, copy, dialog, drag, h, join, nameOf, Past, safely, slider, state, t, toast, url } from './core.js'
import { drop, push } from './app.js'
import { colourPick } from './photo.js'
import { drawLayer, fontsReady } from './layers.js'
import { itemsFrom, pick } from './pick.js'
import { copyCanvas, saveAs } from './photo-save.js'

// A plan is a list of rows, or of columns: how many pictures each has and how large it is.
const across = (...parts) => parts, plans = n => {
  const out = [], add = (kind, parts) => out.push({ kind, parts })
  for (let rows = 1; rows <= Math.min(n, 5); rows++) {
    const per = Math.floor(n / rows), more = n % rows
    if (per > 5) continue
    const even = Array.from({ length: rows }, (_, i) => [per + (i >= rows - more ? 1 : 0), 1])
    add('rows', even)
    if (rows > 1) add('columns', even)
    if (more && rows > 1) add('rows', [...even].reverse())
  }
  // One large picture and the others beside it.
  if (n > 2) for (const kind of ['rows', 'columns']) { add(kind, across([1, 2], [Math.min(n - 1, 6), n > 5 ? .8 : 1], ...n > 7 ? [[n - 7, .8]] : [])); if (n < 8) add(kind, across([n - 1, 1], [1, 2])) }
  const seen = new Set()
  return out.filter(p => { const text = JSON.stringify(cells(p).map(c => c.map(v => v.toFixed(3))).sort()); return p.parts.reduce((s, [c]) => s + c, 0) === n && !seen.has(text) && seen.add(text) }).slice(0, 14)
}
/** The places of the pictures, from 0 to 1. */
function cells({ kind, parts }) {
  const all = parts.reduce((s, [, k]) => s + k, 0), out = []
  let at = 0
  for (const [count, k] of parts) {
    for (let i = 0; i < count; i++) out.push(kind === 'rows' ? [i / count, at / all, 1 / count, k / all] : [at / all, i / count, k / all, 1 / count])
    at += k
  }
  return out
}
const shapes = [['1:1', 1], ['4:5', .8], ['5:4', 1.25], ['3:4', .75], ['4:3', 4 / 3], ['2:3', 2 / 3], ['3:2', 1.5], ['9:16', 9 / 16], ['16:9', 16 / 9]]

export async function openCollage(items) {
  if (!items.length) { items = await pick('photos', { title: t('collagePick') }); if (!items?.length) return }
  if (items.length > 12) { items = items.slice(0, 12); toast(t('collageMost', 12)) }
  let c = { shape: 1, plan: 0, gap: 12, round: 0, ground: '#ffffff', text: '', cells: [] }, chosen = -1, dirty = false, past
  const pictures = new Map()
  const canvas = h('canvas', { style: 'touch-action:none' }), stage = h('div.stage', canvas), panel = h('aside.panel')
  const undo = button('undo-2', t('undo'), () => past.go(-1), { only: true, key: 'Ctrl+Z' }), redo = button('redo-2', t('redo'), () => past.go(1), { only: true, key: 'Ctrl+Y' })
  const el = h('section.page.editor', h('div.top', button('arrow-left', t('back'), () => leave().then(ok => ok && drop(page)), { only: true, key: 'Escape' }), h('div.name', h('b', t('collage'))), undo, redo, button('clipboard-copy', t('copyPicture'), safely(async () => { await copyCanvas(full()); toast(t('copied')) }), { only: true }), button('save', t('save'), () => save(), { cls: 'main', key: 'Ctrl+S' })), h('div.middle', h('div.center', stage), panel))
  const watcher = new ResizeObserver(() => past && draw())
  const page = push({ el, title: () => t('collage'), leave, end: () => watcher.disconnect(), drop: async p => add(await itemsFrom(p)), keys: k => { switch (k) { case 'Ctrl+S': save(); return true; case 'Ctrl+Z': past.go(-1); return true; case 'Ctrl+Y': case 'Ctrl+Shift+Z': past.go(1); return true; case 'Delete': case 'Backspace': remove(); return true } } })
  watcher.observe(stage)
  async function load(i) {
    if (pictures.has(i.path)) return true
    const img = new Image()
    img.src = url.view(i.path, i.modified)
    try { await img.decode(); pictures.set(i.path, img); return true } catch { toast(t('cannotShow', nameOf(i.path))); return false }
  }
  async function add(list) {
    const free = 12 - c.cells.length
    const good = (await Promise.all(list.filter(i => !i.video).slice(0, free).map(async i => await load(i) && i))).filter(Boolean)
    c.cells.push(...good.map(i => ({ path: i.path, x: .5, y: .5, zoom: 1, turn: 0 })))
    c.plan = 0
    if (past) kept()
  }
  await add(items)
  past = new Past(() => c, v => { c = v; chosen = Math.min(chosen, c.cells.length - 1); show() })
  past.change = () => { undo.disabled = !past.canUndo; redo.disabled = !past.canRedo }
  past.change()
  const kept = () => { if (past.keep()) dirty = true; show() }
  const places = () => { const all = plans(c.cells.length); return cells(all[Math.min(c.plan, all.length - 1)] || { kind: 'rows', parts: [[1, 1]] }) }
  /** The place of a picture in pixels, with the gaps around it. */
  const room = (p, W, H) => { const u = Math.min(W, H) / 1000, g = c.gap * u, foot = c.text ? 110 * u : 0; return [g / 2 + p[0] * (W - g) + g / 2, g / 2 + p[1] * (H - g - foot) + g / 2, p[2] * (W - g) - g, p[3] * (H - g - foot) - g] }
  function paint(x, W, H, marks) {
    const u = Math.min(W, H) / 1000
    x.clearRect(0, 0, W, H)
    if (c.ground) { x.fillStyle = c.ground; x.fillRect(0, 0, W, H) }
    x.imageSmoothingQuality = 'high'
    places().forEach((p, n) => {
      const s = c.cells[n], img = s && pictures.get(s.path)
      if (!img) return
      const [a, b, w, g] = room(p, W, H), odd = s.turn % 2, iw = odd ? img.naturalHeight : img.naturalWidth, ih = odd ? img.naturalWidth : img.naturalHeight, k = Math.max(w / iw, g / ih) * s.zoom
      x.save()
      x.beginPath(); x.roundRect(a, b, w, g, c.round / 200 * Math.min(w, g)); x.clip()
      x.translate(a + w * .5 + (iw * k - w) * (.5 - s.x), b + g * .5 + (ih * k - g) * (.5 - s.y)); x.rotate(s.turn * Math.PI / 2)
      x.drawImage(img, -img.naturalWidth * k / 2, -img.naturalHeight * k / 2, img.naturalWidth * k, img.naturalHeight * k)
      x.restore()
      if (marks && n === chosen) { x.lineWidth = 6 * u; x.strokeStyle = getComputedStyle(el).getPropertyValue('--ac'); x.beginPath(); x.roundRect(a, b, w, g, c.round / 200 * Math.min(w, g)); x.stroke() }
    })
    if (c.text) drawLayer(x, { kind: 'text', text: c.text, font: 'Anuphan', bold: true, size: .055 * Math.min(1, W / H) , x: .5, y: 1 - 60 * u / H, color: !c.ground || light(c.ground) ? '#071045' : '#ffffff' }, (a, b) => [a * W, b * H], H)
  }
  const light = v => parseInt(v.slice(1, 3), 16) * .3 + parseInt(v.slice(3, 5), 16) * .59 + parseInt(v.slice(5, 7), 16) * .11 > 128
  function draw() {
    const w0 = stage.clientWidth - 48, h0 = stage.clientHeight - 48
    if (w0 < 10 || h0 < 10) return
    const w = Math.min(w0, h0 * c.shape), g = w / c.shape, d = devicePixelRatio
    canvas.width = Math.round(w * d); canvas.height = Math.round(g * d)
    Object.assign(canvas.style, { width: w + 'px', height: g + 'px', left: (stage.clientWidth - w) / 2 + 'px', top: (stage.clientHeight - g) / 2 + 'px' })
    canvas.classList.toggle('see', !c.ground)
    paint(canvas.getContext('2d'), canvas.width, canvas.height, true)
  }
  const size = () => { const long = 3600; return c.shape >= 1 ? [long, Math.round(long / c.shape)] : [Math.round(long * c.shape), long] }
  function full() { const [w, g] = size(), x = document.createElement('canvas'); x.width = w; x.height = g; paint(x.getContext('2d'), w, g); return x }
  const at = e => { const b = canvas.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * canvas.width, y = (e.clientY - b.top) / b.height * canvas.height; return places().findIndex(p => { const [a, c0, w, g] = room(p, canvas.width, canvas.height); return x >= a && y >= c0 && x <= a + w && y <= c0 + g }) }
  canvas.addEventListener('pointerdown', e => {
    if (e.button) return
    const n = at(e), s = c.cells[n], x0 = e.clientX, y0 = e.clientY, from = s && copy(s)
    if (n !== chosen) { chosen = n; show() }
    if (!s) return
    let to = n
    drag(e, m => {
      to = at(m)
      if (to >= 0 && to !== n) { canvas.style.cursor = 'copy'; return }
      canvas.style.cursor = ''
      const img = pictures.get(s.path), [, , w, g] = room(places()[n], canvas.clientWidth, canvas.clientHeight), odd = s.turn % 2, iw = odd ? img.naturalHeight : img.naturalWidth, ih = odd ? img.naturalWidth : img.naturalHeight, k = Math.max(w / iw, g / ih) * s.zoom, mx = iw * k - w, my = ih * k - g
      if (mx > 1) s.x = clamp(from.x - (m.clientX - x0) / mx, 0, 1)
      if (my > 1) s.y = clamp(from.y - (m.clientY - y0) / my, 0, 1)
      draw()
    }, () => { canvas.style.cursor = ''; if (to >= 0 && to !== n) { c.cells[n] = c.cells[to]; c.cells[to] = from; chosen = to } kept() })
  })
  canvas.addEventListener('wheel', e => { const s = c.cells[at(e)]; if (!s) return; e.preventDefault(); s.zoom = clamp(s.zoom * Math.exp(-e.deltaY * .0015), 1, 8); draw(); clearTimeout(canvas.wait); canvas.wait = setTimeout(kept, 400) }, { passive: false })
  function remove() { if (chosen < 0 || c.cells.length < 2) return; c.cells.splice(chosen, 1); chosen = -1; c.plan = 0; kept() }
  const live = k => ({ input: v => { c[k] = v; draw() }, change: kept })
  function show() {
    const all = plans(c.cells.length), s = c.cells[chosen], top = panel.scrollTop
    const text = h('input', { value: c.text, placeholder: t('collageText'), maxLength: 80, oninput: () => { c.text = text.value; fontsReady([{ text: c.text, bold: true }]).then(draw) }, onchange: kept })
    panel.replaceChildren(...[h('h2', t('collage')), h('h3', t('layout')), h('div.grid.plans', all.map((p, i) => h('button', { 'aria-pressed': String(i === c.plan), 'aria-label': `${t('layout')} ${i + 1}`, onclick: () => { c.plan = i; kept() } }, h('span', cells(p).map(([x, y, w, g]) => h('i', { style: { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: g * 100 + '%' } })))))),
      h('h3', t('ratio')), h('div.chips', shapes.map(([name, v]) => h('button.chip', { 'aria-pressed': String(v === c.shape), onclick: () => { c.shape = v; kept() } }, name))),
      slider(t('gap'), c.gap, { min: 0, max: 80, usual: 12, ...live('gap') }), slider(t('corners'), c.round, { min: 0, max: 100, ...live('round') }), h('h3', t('background')), colourPick(c.ground, v => { c.ground = v; kept() }, true), text,
      button('image-plus', t('addMedia'), safely(async () => { const i = await pick('photos'); if (i?.length) await add(i) }), { disabled: c.cells.length > 11 }),
      s ? [h('h3', t('picture')), slider(t('size'), Math.round(s.zoom * 100), { min: 100, max: 400, usual: 100, show: v => v + '%', input: v => { s.zoom = v / 100; draw() }, change: kept }), h('div.row', button('rotate-cw', t('turnRight'), () => { s.turn = (s.turn + 1) % 4; kept() }, { only: true }), button('replace', t('replacePicture'), safely(async () => { const i = await pick('photos', { many: false }); if (i?.[0] && await load(i[0])) { Object.assign(s, { path: i[0].path, x: .5, y: .5, zoom: 1, turn: 0 }); kept() } }), { only: true }), button('trash-2', t('delete'), remove, { only: true, key: 'Delete' }))] : h('p.hint', t('collageHint'))].flat().filter(Boolean))
    panel.scrollTop = top
    draw()
  }
  async function save() {
    const done = await saveAs(join(state.start.pictures, `${t('collage')} ${new Date().toISOString().slice(0, 10)} ${clock(Date.now() / 1000 % 86400).replace(/:/g, '-')}.jpg`), size(), async () => full(), { alpha: !c.ground })
    if (!done) return false
    dirty = false
    api('scan')
    toast(t('saved', nameOf(done.path)), t('reveal'), () => api('reveal', { path: done.path }))
    openCollage.done = done
    return true
  }
  async function leave() {
    if (!dirty) return true
    const a = await dialog(close => [h('h2', t('unsaved')), h('p', t('unsavedText')), h('div.row.end.wrap', h('button', { onclick: () => close('no') }, t('dontSave')), h('button', { onclick: () => close() }, t('cancel')), h('button.main', { onclick: () => close('yes') }, t('save')))])
    return a === 'no' ? true : a === 'yes' ? save() : false
  }
  show()
}
