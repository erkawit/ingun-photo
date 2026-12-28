// Turns a photo and its recipe into the finished picture, small for the screen or in full size for a file.
// The original is never touched: a recipe is a list of wishes, so every one can be changed later.
import { FLAT, Painter, mat, through, times } from './gl.js'
import { drawLayer, fontsReady, picturesReady } from './layers.js'
import { copy, url } from './core.js'
import { cutMask, paintSpots, strokes } from './retouch.js'

export const fresh = () => copy({
  v: 1, adj: FLAT, curve: null, mixer: null, split: null, look: null, geo: { turn: 0, flipX: false, flipY: false, angle: 0, tiltX: 0, tiltY: 0, crop: [0, 0, 1, 1] },
  vignette: 0, grain: 0, blur: null, masks: [], spots: [], cut: null, layers: [], frame: null,
})
/** Recipes from files may be older or damaged. */
export const readRecipe = r => { const f = fresh(); return r && r.v === 1 ? { ...f, ...r, adj: { ...f.adj, ...r.adj }, geo: { ...f.geo, ...r.geo } } : f }

/** The size of the whole frame before it is cropped, for a photo of this size. */
export const frameSize = (geo, w, h) => geo.turn % 2 ? [h, w] : [w, h]
/** Where each place of the output comes from in the photo. */
export function mapOf(geo, w, h, crop = geo.crop) {
  const [W, H] = frameSize(geo, w, h), a = geo.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a)
  const cropped = mat(crop[2], 0, crop[0], 0, crop[3], crop[1], 0, 0, 1)
  const middle = mat(W, 0, -W / 2, 0, H, -H / 2, 0, 0, 1)
  const tilt = mat(1, 0, 0, 0, 1, 0, geo.tiltX / 100 * .7 / W, geo.tiltY / 100 * .7 / H, 1)
  const turned = mat(c, s, 0, -s, c, 0, 0, 0, 1)
  const inner = times(turned, tilt, middle)
  // As large as it has to be, so that no corner is empty.
  let zoom = 1
  for (const p of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const [x, y] = through(inner, ...p); zoom = Math.max(zoom, Math.abs(x) / (W / 2), Math.abs(y) / (H / 2)) }
  const back = mat(1 / W / zoom, 0, .5, 0, 1 / H / zoom, .5, 0, 0, 1)
  const flip = mat(geo.flipX ? -1 : 1, 0, geo.flipX ? 1 : 0, 0, geo.flipY ? -1 : 1, geo.flipY ? 1 : 0, 0, 0, 1)
  const quarter = [mat(1, 0, 0, 0, 1, 0, 0, 0, 1), mat(0, 1, 0, -1, 0, 1, 0, 0, 1), mat(-1, 0, 1, 0, -1, 1, 0, 0, 1), mat(0, -1, 1, 1, 0, 0, 0, 0, 1)][geo.turn]
  return times(quarter, flip, back, inner, cropped)
}

export class Photo {
  constructor() { this.painter = new Painter(); this.painter.onrestored = () => { this.key = null; this.onrestored?.() } }
  async open(path, m) {
    const img = new Image()
    img.src = url.view(path, m)
    await img.decode()
    this.take(img, img.naturalWidth || 1000, img.naturalHeight || 1000)
  }
  take(img, w, h) { Object.assign(this, { img, w, h, key: null, sized: null, small: null }) }
  /** The photo as a canvas with this longer side. */
  at(side) {
    const f = Math.min(1, side / Math.max(this.w, this.h)), w = Math.max(1, Math.round(this.w * f)), h = Math.max(1, Math.round(this.h * f))
    if (this.sized?.width === w && this.sized.height === h) return this.sized
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const x = c.getContext('2d', { willReadFrequently: side <= 2600 })
    x.imageSmoothingQuality = 'high'
    x.drawImage(this.img, 0, 0, w, h)
    return this.sized = c
  }
  /** A small copy for searching colours. */
  get little() {
    if (!this.small) { const f = Math.min(1, 1280 / Math.max(this.w, this.h)), c = document.createElement('canvas'); c.width = Math.max(1, this.w * f | 0); c.height = Math.max(1, this.h * f | 0); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(this.img, 0, 0, c.width, c.height); this.small = c }
    return this.small
  }
  /** Fills the source texture, with spots mended. Only when something about that changed. */
  source(r, side) {
    const p = this.painter, base = this.at(Math.min(side, p.most)), key = `${base.width}x${base.height}|${JSON.stringify(r.spots)}`
    if (this.key === key) return base
    let canvas = base
    if (r.spots.length) {
      const before = this.mended
      // While painting, only the new spots are mended.
      if (before && before.base === base && r.spots.length >= before.n && JSON.stringify(r.spots.slice(0, before.n)) === before.text) canvas = before.canvas
      else { canvas = document.createElement('canvas'); canvas.width = base.width; canvas.height = base.height; canvas.getContext('2d', { willReadFrequently: true }).drawImage(base, 0, 0) }
      paintSpots(canvas, canvas === before?.canvas ? r.spots.slice(before.n) : r.spots)
      this.mended = { base, canvas, n: r.spots.length, text: JSON.stringify(r.spots) }
    }
    this.texture ||= p.texture(true)
    if (p.lost) return base
    if (!p.gl.isTexture(this.texture)) this.texture = p.texture(true)
    p.fill(this.texture, canvas, 0, 0, true)
    this.key = key
    return base
  }
  mask(m, n) {
    this.maskTextures ||= []
    const t = this.maskTextures[n], text = JSON.stringify([m.kind, m.strokes, m.line, m.round, m.invert, m.range]), g = this.painter.gl
    if (t?.text === text && g.isTexture(t.texture)) return t.texture
    const texture = t && g.isTexture(t.texture) ? t.texture : this.painter.texture()
    this.painter.fill(texture, maskCanvas(m, this.w, this.h))
    this.maskTextures[n] = { text, texture }
    return texture
  }
  cutTexture(cut) {
    const text = JSON.stringify(cut.steps) + cut.soft, g = this.painter.gl
    if (this.cutText === text && this.cutTex && g.isTexture(this.cutTex)) return this.cutTex
    if (!this.cutTex || !g.isTexture(this.cutTex)) this.cutTex = this.painter.texture()
    this.painter.fill(this.cutTex, cutMask(this.little, cut))
    this.cutText = text
    return this.cutTex
  }
  /** Draws to the painter's own canvas. `side` is the longer side of the photo to work with. */
  paint(r, w, h, side, { crop = r.geo.crop, bare = false, showMask = -1 } = {}) {
    const p = this.painter, base = this.source(r, side), [bw, bh] = [base.width, base.height], scale = Math.max(bw, bh) / Math.max(this.w, this.h)
    let now = this.texture
    if (!bare) {
      const first = p.grade(now, bw, bh, { ...r, scale: Math.max(1, scale) }, 'graded')
      if (first) { p.mips(first); now = first.texture }
      let other = 0
      r.masks.forEach((m, n) => {
        const t = p.grade(now, bw, bh, { adj: n === showMask ? { ...FLAT, exposure: 0, temp: 100, tint: 100, saturation: 60 } : m.adj, scale: Math.max(1, scale) }, 'mask' + (other ^= 1), this.mask(m, n))
        if (t) { p.mips(t); now = t.texture }
      })
    }
    p.size(w, h)
    p.clear(null, w, h)
    const c = r.cut && !bare && r.cut.steps.length ? r.cut : null, rgb = hex(c?.color || '#ffffff')
    p.place(now, [bw, bh], mapOf(r.geo, this.w, this.h, crop), w, h, bare ? {} : { cut: c && this.cutTexture(c), ground: { none: 0, color: 1, blur: 2 }[c?.ground] || 0, groundColor: [...rgb, c?.ground === 'blur' ? (c.blur ?? 60) / 100 : 1], vignette: r.vignette, grain: r.grain, blur: r.blur?.amount ? r.blur : null })
    return p.canvas
  }
  /** The finished picture as a canvas. */
  finish(r, w, h, side = Infinity, options = {}) {
    const c = options.canvas || document.createElement('canvas'), f = frameRoom(r.frame, w, h), crop = options.crop || r.geo.crop
    if (c.width !== w + f.x * 2 || c.height !== h + f.top + f.bottom) { c.width = w + f.x * 2; c.height = h + f.top + f.bottom }
    const x = c.getContext('2d')
    x.setTransform(1, 0, 0, 1, 0, 0)
    x.clearRect(0, 0, c.width, c.height)
    if (r.frame) { x.fillStyle = r.frame.color; if (!r.frame.clear) x.fillRect(0, 0, c.width, c.height) }
    x.save()
    if (r.frame?.round) { x.beginPath(); x.roundRect(f.x, f.top, w, h, r.frame.round / 200 * Math.min(w, h)); x.clip() }
    x.drawImage(this.paint(r, w, h, side, options), f.x, f.top)
    if (!options.bare) {
      x.beginPath(); x.rect(f.x, f.top, w, h); x.clip()
      const unit = h / crop[3], at = (a, b) => [f.x + (a - crop[0]) / crop[2] * w, f.top + (b - crop[1]) / crop[3] * h]
      r.layers.forEach(l => { if (l !== options.without) drawLayer(x, l, at, unit) })
    }
    x.restore()
    return c
  }
  ready = r => Promise.all([fontsReady(r.layers), picturesReady(r.layers)])
  end() { this.painter.end() }
}
/** The room that a frame needs around the picture. */
export function frameRoom(f, w, h) {
  if (!f) return { x: 0, top: 0, bottom: 0 }
  const s = Math.round(f.size / 100 * .25 * Math.min(w, h))
  return { x: s, top: s, bottom: f.kind === 'instant' ? Math.round(s * 3.4) : s }
}
export const outputSize = (r, w, h) => { const [W, H] = frameSize(r.geo, w, h); return [Math.max(1, Math.round(W * r.geo.crop[2])), Math.max(1, Math.round(H * r.geo.crop[3]))] }
export const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255)

/** Where a local change works: white is fully, black not at all. */
function maskCanvas(m, w, h) {
  const f = Math.min(1, 1024 / Math.max(w, h)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * f)); c.height = Math.max(1, Math.round(h * f))
  const x = c.getContext('2d')
  x.fillStyle = '#000'
  x.fillRect(0, 0, c.width, c.height)
  if (m.kind === 'brush') strokes(x, m.strokes, c.width, c.height)
  else if (m.kind === 'line') {
    const [ax, ay, bx, by] = m.line, g = x.createLinearGradient(ax * c.width, ay * c.height, bx * c.width, by * c.height)
    for (let i = 0; i <= 8; i++) { const t = i / 8, v = Math.round((1 - t * t * (3 - 2 * t)) * 255); g.addColorStop(t, `rgb(${v},${v},${v})`) }
    x.fillStyle = g; x.fillRect(0, 0, c.width, c.height)
  } else {
    const { x: cx, y: cy, rx, ry, turn = 0, soft = 50 } = m.round
    x.translate(cx * c.width, cy * c.height); x.rotate(turn * Math.PI / 180); x.scale(rx * c.height, ry * c.height)
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 1), from = 1 - soft / 100
    for (let i = 0; i <= 8; i++) { const t = i / 8, v = Math.round((1 - t * t * (3 - 2 * t)) * 255); g.addColorStop(Math.min(1, from + (1 - from) * t), `rgb(${v},${v},${v})`) }
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill()
    x.setTransform(1, 0, 0, 1, 0, 0)
  }
  if (m.invert) { x.globalCompositeOperation = 'difference'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height) }
  return c
}

/** Counts the colours of a canvas: 256 steps for red, green, blue and light. */
export function count(canvas) {
  const s = document.createElement('canvas'), f = Math.min(1, 260 / Math.max(canvas.width, canvas.height))
  s.width = Math.max(1, canvas.width * f | 0); s.height = Math.max(1, canvas.height * f | 0)
  const x = s.getContext('2d', { willReadFrequently: true })
  x.drawImage(canvas, 0, 0, s.width, s.height)
  const d = x.getImageData(0, 0, s.width, s.height).data, n = [0, 1, 2, 3].map(() => new Uint32Array(256))
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { n[0][d[i]]++; n[1][d[i + 1]]++; n[2][d[i + 2]]++; n[3][Math.round(d[i] * .2126 + d[i + 1] * .7152 + d[i + 2] * .0722)]++ }
  return { n, d }
}
/** Finds settings that use the whole range of light and take away a colour cast. */
export function automatic(photo) {
  const { n, d } = count(photo.little), light = n[3], all = light.reduce((a, b) => a + b, 0) || 1
  const part = p => { let s = 0; for (let i = 0; i < 256; i++) if ((s += light[i]) >= all * p) return i / 255; return 1 }
  const [low, mid, high] = [part(.004), part(.5), part(.996)]
  let r = 0, g = 0, b = 0, k = 0, colour = 0
  for (let i = 0; i < d.length; i += 4) { const hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]), s = hi ? (hi - lo) / hi : 0; colour += s; if (s < .28 && hi > 40 && hi < 245) { r += d[i]; g += d[i + 1]; b += d[i + 2]; k++ } }
  colour /= d.length / 4
  const round = (v, m) => Math.round(Math.max(-m, Math.min(m, v)))
  const cast = k > all * .05 ? { temp: round(-Math.log2(r / b) * 45, 22), tint: round(-Math.log2(2 * g / (r + b)) * -70, 14) } : {}
  return { ...cast, exposure: round(Math.log2(.46 / Math.max(.06, mid)) * 13, 26), highlights: round((high - .9) * -220, 24), shadows: round((.3 - part(.25)) * 90, 30), whites: round((1 - high) * 150, 38), blacks: round(-low * 190, 32), contrast: round((.62 - (part(.9) - part(.1))) * 40, 16), vibrance: round((.42 - colour) * 60, 24), clarity: 6 }
}
