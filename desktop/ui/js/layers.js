// Things that lie on a picture or film: words, shapes, stickers, drawings, other pictures and covered areas.
// Places count from 0 to 1 over the frame, and all sizes are parts of its height, so they fit every resolution.
import { h, url, clamp } from './core.js'

export const fonts = ['Anuphan', 'Kanit', 'Sarabun', 'Mali', 'Itim', 'Sriracha', 'Charm', 'Chonburi', 'Pattaya', 'Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Impact', 'Verdana']
export const textStyles = [
  { color: '#ffffff', shadow: 40 }, { color: '#ffffff', stroke: 12, strokeColor: '#071045' }, { color: '#071045', back: '#ffffff', round: 30 }, { color: '#ffffff', back: '#0052f5', round: 100 },
  { color: '#ffd34d', stroke: 14, strokeColor: '#000000', bold: true }, { color: '#ff3e6c', stroke: 16, strokeColor: '#ffffff', bold: true }, { color: '#ffffff', back: '#000000a0', round: 0 }, { color: '#7fffd4', glow: '#00c8ff' },
]
export const shapes = ['rect', 'round', 'ellipse', 'line', 'arrow', 'triangle', 'star', 'heart', 'bubble', 'check']
export const stickers = '😀😂🥰😍😎🤩🥳😭😱🤔👍👏🙏💪🫶❤️🔥✨⭐🎉🎂🎁🌈☀️🌙⚡❄️🌸🌻🍀🐱🐶🐻🐼🦊🦁🐰🐘🍜🍚🍕🍰☕🧋✈️🏖️🏔️🚗📍📷🎬🎵💯✅❌❓❗➡️⬅️⬆️⬇️🇹🇭'
const cut = new Intl.Segmenter('en', { granularity: 'grapheme' })
export const stickerList = [...cut.segment(stickers)].map(s => s.segment)

/** Web fonts have to be there before a canvas can write with them. */
export const fontsReady = layers => Promise.all(layers.filter(l => l.text).flatMap(l => [`${l.italic ? 'italic ' : ''}${l.bold ? 700 : 400} 40px "${l.font || 'Anuphan'}"`].map(f => document.fonts.load(f, l.text).catch(() => { }))))
const pictures = new Map()
/** A picture that is laid over another one. */
export function pictureOf(path) {
  if (!pictures.has(path)) { const i = new Image(); i.src = path.startsWith('data:') ? path : url.view(path); pictures.set(path, i) }
  return pictures.get(path)
}
export const picturesReady = layers => Promise.all(layers.filter(l => l.kind === 'picture').map(l => pictureOf(l.path).decode().catch(() => { })))

const brush = document.createElement('canvas').getContext('2d')
function write(l) {
  const size = 100, bold = l.bold ? 700 : 400
  brush.font = `${l.italic ? 'italic ' : ''}${bold} ${size}px "${l.font || 'Anuphan'}", "Noto Sans Thai", "Leelawadee UI", sans-serif`
  brush.letterSpacing = (l.space || 0) + 'px'
  const lines = (l.text || ' ').split('\n'), high = size * (l.lineHeight || 1.3)
  const wide = Math.max(...lines.map(t => brush.measureText(t).width), 10)
  return { lines, high, wide, font: brush.font, size }
}
/** How wide and high a layer is, in parts of the frame's height. */
export function sizeOf(l) {
  if (l.kind === 'text' || l.kind === 'sticker') {
    const w = write(l), pad = l.back ? 30 : 6
    return [(w.wide + pad * 2) / 100 * l.size, (w.high * w.lines.length + pad * (l.back ? .7 : 1)) / 100 * l.size]
  }
  return [l.w, l.h]
}

const outline = {
  rect: (c, w, g) => c.rect(-w / 2, -g / 2, w, g),
  round: (c, w, g) => c.roundRect(-w / 2, -g / 2, w, g, Math.min(w, g) * .18),
  ellipse: (c, w, g) => c.ellipse(0, 0, w / 2, g / 2, 0, 0, 7),
  triangle: (c, w, g) => { c.moveTo(0, -g / 2); c.lineTo(w / 2, g / 2); c.lineTo(-w / 2, g / 2); c.closePath() },
  star: (c, w, g) => { for (let i = 0; i < 10; i++) { const r = i % 2 ? .2 : .5, a = i * Math.PI / 5; c.lineTo(Math.sin(a) * r * w, -Math.cos(a) * r * g) } c.closePath() },
  heart: (c, w, g) => { c.moveTo(0, g * .5); c.bezierCurveTo(-w * .7, g * .02, -w * .48, -g * .62, 0, -g * .24); c.bezierCurveTo(w * .48, -g * .62, w * .7, g * .02, 0, g * .5) },
  bubble: (c, w, g) => { c.roundRect(-w / 2, -g / 2, w, g * .8, Math.min(w, g) * .16); c.moveTo(-w * .28, g * .29); c.lineTo(-w * .32, g * .5); c.lineTo(-w * .08, g * .29) },
  line: (c, w) => { c.moveTo(-w / 2, 0); c.lineTo(w / 2, 0) },
  arrow: (c, w, g) => { const k = Math.min(w * .4, g * .5 || w * .2); c.moveTo(-w / 2, 0); c.lineTo(w / 2, 0); c.moveTo(w / 2 - k, -k * .75); c.lineTo(w / 2, 0); c.lineTo(w / 2 - k, k * .75) },
  check: (c, w, g) => { c.moveTo(-w / 2, 0); c.lineTo(-w * .12, g * .4); c.lineTo(w / 2, -g * .4) },
}
const open = s => s === 'line' || s === 'arrow' || s === 'check'

/** Draws one layer. `at` turns a place of the frame into pixels, `unit` is the height of the frame in pixels. */
export function drawLayer(c, l, at, unit) {
  c.save()
  c.globalAlpha = (l.alpha ?? 100) / 100
  c.globalCompositeOperation = { multiply: 'multiply', screen: 'screen', overlay: 'overlay', add: 'lighter', soft: 'soft-light' }[l.blend] || 'source-over'
  if (l.kind === 'draw') {
    c.lineCap = c.lineJoin = 'round'
    for (const s of l.lines) {
      c.globalAlpha = (l.alpha ?? 100) / 100 * (s.pen === 'marker' ? .45 : 1)
      c.globalCompositeOperation = s.pen === 'marker' ? 'multiply' : 'source-over'
      c.strokeStyle = c.fillStyle = s.color
      c.shadowBlur = s.pen === 'glow' ? s.size * unit * 1.2 : 0
      c.shadowColor = s.color
      if (s.pen === 'glow') c.strokeStyle = '#fff'
      c.lineWidth = s.size * unit
      c.beginPath()
      const p = []
      for (let i = 0; i < s.points.length; i += 2) p.push(at(s.points[i], s.points[i + 1]))
      if (p.length === 1) { c.arc(...p[0], s.size * unit / 2, 0, 7); c.fill(); continue }
      c.moveTo(...p[0])
      for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2)
      c.lineTo(...p.at(-1))
      c.stroke()
    }
    return c.restore()
  }
  if (l.kind === 'hide') { hide(c, l, at, unit); return c.restore() }
  c.translate(...at(l.x, l.y))
  c.rotate((l.turn || 0) * Math.PI / 180)
  if (l.flip) c.scale(-1, 1)
  if (l.kind === 'text' || l.kind === 'sticker') {
    const w = write(l), k = l.size * unit / 100
    c.scale(k, k)
    c.font = w.font
    c.letterSpacing = (l.space || 0) + 'px'
    c.textBaseline = 'middle'
    const tall = w.high * w.lines.length
    if (l.back) { c.fillStyle = l.back; c.beginPath(); c.roundRect(-w.wide / 2 - 28, -tall / 2 - 8, w.wide + 56, tall + 16, (l.round || 0) / 100 * Math.min(60, tall / 2)); c.fill() }
    c.textAlign = l.align || 'center'
    const x = l.align === 'left' ? -w.wide / 2 : l.align === 'right' ? w.wide / 2 : 0
    const each = work => w.lines.forEach((t, i) => work(t, x, (i + .5) * w.high - tall / 2 + 3))
    c.lineJoin = 'round'
    if (l.shadow) { c.shadowColor = `rgba(0,0,0,${Math.min(1, l.shadow / 60)})`; c.shadowBlur = l.shadow * .3 * k; c.shadowOffsetY = l.shadow * .08 * k }
    if (l.glow) { c.shadowColor = l.glow; c.shadowBlur = 30 * k; c.fillStyle = l.glow; each((t, x, y) => c.fillText(t, x, y)) }
    if (l.stroke) { c.strokeStyle = l.strokeColor || '#000'; c.lineWidth = l.stroke; each((t, x, y) => c.strokeText(t, x, y)); c.shadowColor = 'transparent' }
    c.fillStyle = l.color || '#fff'
    each((t, x, y) => c.fillText(t, x, y))
  } else if (l.kind === 'shape') {
    c.beginPath()
    outline[l.shape](c, l.w * unit, l.h * unit)
    c.lineJoin = c.lineCap = 'round'
    if (l.fill && !open(l.shape)) { c.fillStyle = l.fill; c.fill() }
    if (l.line) { c.strokeStyle = l.color; c.lineWidth = l.line * unit; c.stroke() }
  } else if (l.kind === 'picture') {
    const i = pictureOf(l.path), w = l.w * unit, g = l.h * unit
    if (l.round) { c.beginPath(); c.roundRect(-w / 2, -g / 2, w, g, l.round / 200 * Math.min(w, g)); c.clip() }
    if (i.complete && i.naturalWidth) { c.imageSmoothingQuality = 'high'; c.drawImage(i, -w / 2, -g / 2, w, g) }
  }
  c.restore()
}
/** Makes an area unreadable, using what was drawn below it. */
function hide(c, l, at, unit) {
  const [x, y] = at(l.x, l.y), w = l.w * unit, g = l.h * unit
  c.beginPath()
  if (l.round) c.ellipse(x, y, w / 2, g / 2, 0, 0, 7)
  else c.rect(x - w / 2, y - g / 2, w, g)
  c.clip()
  if (l.style === 'black') { c.fillStyle = l.color || '#000'; c.fillRect(x - w / 2, y - g / 2, w, g); return }
  // The average of whole blocks: nothing finer is left in the file. Squares are counted from the size of the frame.
  const block = Math.max(2, (l.block || 40) / 1000 * unit), nw = Math.max(1, Math.round(w / block)), ng = Math.max(1, Math.round(g / block))
  const small = document.createElement('canvas')
  let sw = Math.max(nw, Math.ceil(w)), sg = Math.max(ng, Math.ceil(g)), from = c.canvas, fx = x - w / 2, fy = y - g / 2, fw = w, fg = g
  do {
    sw = Math.max(nw, sw >> 1); sg = Math.max(ng, sg >> 1)
    const next = document.createElement('canvas')
    next.width = sw; next.height = sg
    next.getContext('2d').drawImage(from, fx, fy, fw, fg, 0, 0, sw, sg)
    ;[from, fx, fy, fw, fg] = [next, 0, 0, sw, sg]
  } while (sw > nw || sg > ng)
  small.width = nw; small.height = ng
  small.getContext('2d').drawImage(from, 0, 0)
  c.imageSmoothingEnabled = l.style === 'blur'
  c.imageSmoothingQuality = 'high'
  c.drawImage(small, x - w / 2, y - g / 2, w, g)
}
/** Whether a place of the frame is on a layer. `shape` is the width of the frame over its height. */
export function hits(l, x, y, shape, near = .012) {
  if (l.kind === 'draw') return l.lines.some(s => { for (let i = 0; i < s.points.length; i += 2) if (Math.hypot((s.points[i] - x) * shape, s.points[i + 1] - y) < s.size / 2 + near) return true })
  const [w, g] = sizeOf(l), a = -(l.turn || 0) * Math.PI / 180, dx = (x - l.x) * shape, dy = y - l.y
  return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) < Math.max(w / 2, .02) + near && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) < Math.max(g / 2, .02) + near
}

/** Handles to move, stretch and turn a layer. `frame()` tells where the frame lies: {left, top, w, h} in pixels of the parent. */
export function handles(parent, frame, get, change, end) {
  const box = h('div.handles', { hidden: true })
  const knob = (name, start) => h('i.' + name, { onpointerdown: e => { e.stopPropagation(); e.preventDefault(); start(e) } })
  const pull = (e, move) => {
    const m = x => { move(x); draw() }, u = () => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); end() }
    addEventListener('pointermove', m); addEventListener('pointerup', u)
  }
  const middle = () => { const b = parent.getBoundingClientRect(), f = frame(), l = get(); return [b.left + f.left + l.x * f.w, b.top + f.top + l.y * f.h] }
  const stretch = e => {
    const l = { ...get() }, [cx, cy] = middle(), d = Math.hypot(e.clientX - cx, e.clientY - cy)
    pull(e, m => { const k = clamp(Math.hypot(m.clientX - cx, m.clientY - cy) / d, .03, 60); change(l.size ? { size: clamp(l.size * k, .01, 3) } : { w: l.w * k, h: l.h * k }) })
  }
  const side = (e, wide) => {
    const l = { ...get() }, [cx, cy] = middle(), a = -(l.turn || 0) * Math.PI / 180, f = frame()
    pull(e, m => { const dx = m.clientX - cx, dy = m.clientY - cy; change(wide ? { w: Math.max(.01, Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) * 2 / f.h) } : { h: Math.max(.005, Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) * 2 / f.h) }) })
  }
  const turn = e => { const [cx, cy] = middle(); pull(e, m => { let a = Math.atan2(m.clientX - cx, cy - m.clientY) * 180 / Math.PI; for (const s of [0, 90, -90, 180, -180]) if (Math.abs(a - s) < 3) a = s; change({ turn: Math.round(a) }) }) }
  box.append(...['nw', 'ne', 'sw', 'se'].map(n => knob(n, stretch)), knob('e', e => side(e, true)), knob('s', e => side(e, false)), knob('turn', turn))
  parent.append(box)
  function draw() {
    const l = get()
    box.hidden = !l || l.kind === 'draw'
    if (box.hidden) return
    const f = frame(), [w, g] = sizeOf(l)
    box.classList.toggle('sized', !!l.size || l.kind === 'clip')
    box.classList.toggle('hiding', l.kind === 'hide')
    Object.assign(box.style, { left: f.left + l.x * f.w - w * f.h / 2 + 'px', top: f.top + l.y * f.h - g * f.h / 2 + 'px', width: w * f.h + 'px', height: g * f.h + 'px', transform: `rotate(${l.turn || 0}deg)` })
  }
  return draw
}
