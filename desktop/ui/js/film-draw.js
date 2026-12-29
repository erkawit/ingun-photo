// Draws a moment of a film, for the preview as well as for the finished file.
import { api, copy, send, url } from './core.js'
import { Painter, mat, times } from './gl.js'
import { hex } from './photo-draw.js'
import { drawLayer, fontsReady, picturesReady } from './layers.js'
import { lay, longOf, placeAt, soundsOf } from './film-model.js'

export const changes = ['fade', 'black', 'white', 'slideLeft', 'slideRight', 'slideUp', 'wipe', 'circle', 'zoom', 'blur', 'pixel', 'clock']
export const textMotions = ['none', 'fade', 'rise', 'pop', 'slide', 'type']
const cutter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** How large a clip is before its own scale, in pixels of the film. */
export const fitted = (c, w, h, W, H) => { const k = (c.fit === 'cover' ? Math.max : Math.min)(W / w, H / h); return [w * k, h * k] }
/** From places in the film to places in the source. */
function mapOf(c, at, w, h, W, H) {
  const [dw, dh] = fitted(c, w, h, W, H).map(v => v * Math.max(.01, at.scale / 100)), a = -(at.turn || 0) * Math.PI / 180
  return times(mat((c.flipX ? -1 : 1) / dw, 0, .5, 0, (c.flipY ? -1 : 1) / dh, .5, 0, 0, 1), mat(Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1), mat(W, 0, -(.5 + at.x) * W, 0, H, -(.5 + at.y) * H, 0, 0, 1))
}

export class FilmPainter {
  constructor(canvas) { this.painter = new Painter(canvas); this.words = new Map() }
  /** `source(clip, moment)` gives { texture, w, h }, or nothing while it is not ready. */
  paint(p, t, W, H, source, screen = true) {
    const g = this.painter, { main, over } = lay(p), now = main.filter(m => t >= m.at && t < m.end).slice(-2), ground = [...hex(p.ground), 1]
    const film = g.target('film', W, H)
    const one = (m, name) => { const to = g.target(name, W, H); g.clear(to, W, H, ground); this.clip(m, t, W, H, source, to, name); return to }
    if (now.length === 2 && now[1].over) {
      const a = one(now[0], 'one'), b = one(now[1], 'two')
      g.change(a.texture, b.texture, Math.min(1, (t - now[1].at) / now[1].over), Math.max(0, changes.indexOf(now[1].clip.change.kind)), W, H, film)
    } else { g.clear(film, W, H, ground); if (now.length) this.clip(now.at(-1), t, W, H, source, film, 'one') }
    over.forEach((m, n) => t >= m.at && t < m.end && this.clip(m, t, W, H, source, film, 'over' + n % 3))
    for (const l of p.texts) if (t >= l.at && t < l.at + l.long) this.text(l, t - l.at, W, H, film)
    if (screen) { g.size(W, H); g.plain(film.texture, W, H) }
    return film
  }
  clip({ clip: c, at }, t, W, H, source, to, name) {
    const s = source(c, t - at)
    if (!s) return
    const g = this.painter, place = placeAt(c, t - at)
    const graded = (c.adj || c.look) && g.grade(s.texture, s.w, s.h, { adj: c.adj, look: c.look, scale: 1 }, 'graded-' + name)
    if (graded) g.mips(graded)
    const texture = graded ? graded.texture : s.texture, size = [s.w, s.h]
    if (c.fit === 'blur') g.place(texture, size, mapOf({ ...c, fit: 'cover' }, { x: 0, y: 0, scale: 108, turn: 0 }, s.w, s.h, W, H), W, H, { blur: { amount: 260, kind: 'round', x: .5, y: .5, size: 0 }, alpha: .85 }, to, 'normal')
    g.place(texture, size, mapOf(c, place, s.w, s.h, W, H), W, H, { alpha: place.alpha / 100, key: c.key ? c.key.amount / 100 : 0, keyColor: c.key ? hex(c.key.color) : [0, 1, 0], vignette: c.vignette || 0, grain: c.grain || 0, seed: Math.floor(t * 24) % 97, box: c.box ? [c.box[0], c.box[1], 1 - c.box[2], 1 - c.box[3]] : [0, 0, 1, 1] }, to, c.blend || 'normal')
  }
  text(l, t, W, H, to) {
    const g = this.painter, layer = l.layer, left = l.long - t, near = Math.min(1, l.long / 2, .45), step = Math.min(t, left) / near, e = step >= 1 ? 1 : 1 - (1 - step) ** 3, kind = l.motion || 'none'
    let shown = layer
    if (kind === 'type' && layer.kind === 'text') { const all = [...cutter.segment(layer.text)].map(s => s.segment), n = Math.min(all.length, Math.ceil(t / Math.min(.07, l.long * .6 / all.length))); if (n < all.length) shown = { ...layer, text: all.slice(0, n).join('') } }
    const key = JSON.stringify([shown, W, H])
    let w = this.words.get(l.id)
    if (w?.key !== key || !g.gl.isTexture(w.texture)) {
      const c = this.sheet ||= document.createElement('canvas')
      c.width = W; c.height = H
      drawLayer(c.getContext('2d'), shown, (x, y) => [x * W, y * H], H)
      w = { key, texture: w && g.gl.isTexture(w.texture) ? w.texture : g.texture() }
      g.fill(w.texture, c)
      this.words.set(l.id, w)
    }
    const k = kind === 'pop' ? .3 + .7 * e : 1, dx = kind === 'slide' ? (1 - e) * (t < left ? -.3 : .3) : 0, dy = kind === 'rise' ? (1 - e) * .08 : 0
    g.place(w.texture, [W, H], mat(1 / k, 0, layer.x - (layer.x + dx) / k, 0, 1 / k, layer.y - (layer.y + dy) / k, 0, 0, 1), W, H, { alpha: kind === 'none' || kind === 'type' ? 1 : e }, to, 'normal')
  }
  /** Lets go of what belongs to clips that are gone. */
  tidy(p) { const there = new Set(p.texts.map(l => l.id)); for (const [id, w] of this.words) if (!there.has(id)) { this.painter.drop(w.texture); this.words.delete(id) } }
  end() { this.painter.end() }
}
export const wordsReady = p => Promise.all([fontsReady(p.texts.map(t => t.layer)), picturesReady(p.texts.map(t => t.layer))])

const stillAt = c => c.still !== undefined ? url.still(c.path, c.still) : url.view(c.path)
export async function loadPicture(c, most) {
  const i = new Image()
  i.src = stillAt(c)
  await i.decode()
  const f = Math.min(1, most / Math.max(i.naturalWidth, i.naturalHeight))
  const x = document.createElement('canvas')
  x.width = Math.max(1, Math.round((i.naturalWidth || 1000) * f)); x.height = Math.max(1, Math.round((i.naturalHeight || 1000) * f))
  const d = x.getContext('2d')
  d.imageSmoothingQuality = 'high'
  d.drawImage(i, 0, 0, x.width, x.height)
  return x
}

/** Reads the frames of one clip in their order, as the engine sends them. */
class Frames {
  constructor(c, fps, W, H) {
    // No more pixels than the film shows.
    const most = Math.max(...[c, ...c.keys || []].map(k => (k.scale || 100) / 100)), [dw, dh] = fitted(c.fit === 'blur' ? { fit: 'contain' } : c, c.w, c.h, W, H), f = Math.min(1, Math.max(dw * most / c.w, dh * most / c.h, .05))
    this.w = Math.max(2, Math.round(c.w * f)); this.h = Math.max(2, Math.round(c.h * f))
    this.size = this.w * this.h * 4
    this.stop = new AbortController()
    this.address = url.next(`frames?p=${encodeURIComponent(c.path)}&start=${c.start}&length=${c.length}&speed=${c.speed}&fps=${fps}&w=${this.w}&h=${this.h}`)
    this.frame = new Uint8Array(this.size)
    this.at = -1
    this.rest = null
  }
  async next() {
    if (!this.reader) { const r = await fetch(this.address, { signal: this.stop.signal }); if (!r.ok) throw new Error(await r.text()); this.reader = r.body.getReader() }
    const into = new Uint8Array(this.size)
    let have = 0
    while (have < this.size) {
      if (!this.rest) { const { done, value } = await this.reader.read(); if (done) return false; this.rest = value }
      const n = Math.min(this.rest.length, this.size - have)
      into.set(n === this.rest.length ? this.rest : this.rest.subarray(0, n), have)
      have += n
      this.rest = n === this.rest.length ? null : this.rest.subarray(n)
    }
    this.frame = into
    return true
  }
  /** Goes on to frame `n`. When the video ends early, its last frame stays. */
  async go(n) {
    while (this.at < n && !this.over) { if (await this.next()) this.at++; else this.over = true }
    if (this.over && this.at < 0) throw new Error('no picture in ' + this.address)
  }
  end() { this.stop.abort(); this.reader?.cancel().catch(() => { }) }
}

/** Makes the file. `tell(part)` hears how far it is, and `stop.now` ends it. */
export async function writeFilm(film, { path, w, h, fps, crf }, tell, stop) {
  const p = copy(film), { main, over, total } = lay(p), all = [...main, ...over], frames = Math.max(1, Math.round(total * fps))
  await wordsReady(p)
  const drawer = new FilmPainter(), g = drawer.painter, open = new Map(), data = [new Uint8Array(w * h * 4), new Uint8Array(w * h * 4)]
  const { id } = await api('film-start', { path, w, h, fps, crf, seconds: frames / fps, sounds: soundsOf(p) })
  let sent = Promise.resolve(), sending
  try {
    for (let n = 0; n < frames; n++) {
      if (stop.now) throw new Error('stopped')
      const t = (n + .001) / fps
      for (const m of all) {
        const c = m.clip
        if (t >= m.end && open.has(c.id)) { const s = open.get(c.id); s.frames?.end(); g.drop(s.texture); open.delete(c.id) }
        if (t < m.at || t >= m.end) continue
        let s = open.get(c.id)
        if (!s) {
          s = { small: !c.video || c.fit === 'blur' }; s.texture = g.texture(s.small)
          if (c.video) { s.frames = new Frames(c, fps, w, h); s.w = s.frames.w; s.h = s.frames.h } else { const x = await loadPicture(c, Math.min(4096, Math.max(w, h) * 2)); g.fill(s.texture, x, 0, 0, true); s.w = x.width; s.h = x.height }
          open.set(c.id, s)
        }
        if (s.frames) { const was = s.frames.at; await s.frames.go(Math.round((t - m.at) * fps)); if (s.frames.at !== was) g.fill(s.texture, s.frames.frame, s.w, s.h, s.small) }
      }
      if (g.lost) throw new Error('The graphics card stopped.')
      const done = drawer.paint(p, t, w, h, c => open.get(c.id), false), buffer = data[n % 2]
      g.read(done, w, h, buffer)
      // The frame before may still be on its way from the other buffer.
      if (sending) await sending
      sending = sent = send('frame?id=' + id, buffer)
      sent.catch(() => { })
      tell((n + 1) / frames)
    }
    await sent
    return await api('film-end', { id })
  } catch (e) { api('film-stop', { id }).catch(() => { }); throw e } finally { for (const s of open.values()) s.frames?.end(); drawer.end() }
}
/** Pictures and videos for the preview, played by the web engine itself. */
export class Sources {
  constructor(painter, changed, note, playable) { Object.assign(this, { g: painter, changed, note, playable, all: new Map() }) }
  /** Prepares a clip, and gives it. */
  get(c) {
    const key = c.path + '|' + (c.still ?? '')
    let s = this.all.get(c.id)
    if (s?.key === key) return s
    if (s) this.forget(c.id)
    s = { key, used: performance.now() }
    this.all.set(c.id, s)
    if (c.video || c.seconds && !c.w) {
      s.video = document.createElement(c.w ? 'video' : 'audio')
      s.video.preload = 'auto'; s.video.playsInline = true; s.video.preservesPitch = true
      s.video.addEventListener('seeked', () => { s.fresh = true; this.changed() })
      this.playable(s.video, c.path, d => this.note(d)).then(() => {
        // Neither the video nor its copy plays here: single pictures from the engine take its place.
        s.dead = !!c.w && !s.video.videoWidth
        s.ready = s.fresh = true
        this.changed()
      }).catch(() => { s.dead = s.ready = true; this.changed() })
    } else loadPicture(c, 2560).then(x => { s.picture = x; s.fresh = s.ready = true; this.changed() }).catch(() => { s.missing = true; this.changed() })
    return s
  }
  /** Brings a video or sound to its moment. `t` counts inside the file. */
  follow(s, t, playing, speed, volume) {
    const v = s.video
    s.used = performance.now()
    if (!v || !s.ready) return
    if (s.dead) {
      const at = Math.round(t * 10) / 10
      if (v.videoWidth === 0 && s.at !== at && !s.loading) { s.loading = true; const i = new Image(); i.src = url.still(v.path || s.key.split('|')[0], at); i.decode().then(() => { s.picture = i; s.fresh = true }).catch(() => { }).finally(() => { s.at = at; s.loading = false; this.changed() }) }
      return
    }
    v.volume = Math.min(1, Math.max(0, volume)); v.playbackRate = Math.min(16, Math.max(.1, speed))
    const off = Math.abs(v.currentTime - t), end = v.duration - .03
    if (playing) { if (off > .25 * Math.max(1, speed) && !v.seeking) v.currentTime = Math.min(t, end); if (v.paused && t < end) v.play().catch(() => { }) }
    else { if (!v.paused) v.pause(); if (off > .008 && !v.seeking) v.currentTime = Math.min(t, end) }
  }
  texture(c) {
    const s = this.get(c), g = this.g, from = s.dead || !s.video ? s.picture : s.video
    if (!from || s.video && !s.dead && s.video.readyState < 2) return s.texture ? s : null
    if (!s.texture || !g.gl.isTexture(s.texture)) { s.texture = g.texture(true); s.fresh = true }
    if (s.fresh || s.video && !s.video.paused) { g.fill(s.texture, from, 0, 0, true); s.w = from.videoWidth || from.naturalWidth || from.width; s.h = from.videoHeight || from.naturalHeight || from.height; s.fresh = false }
    return s
  }
  /** Everything that is not heard or seen now rests, and what was not used for long is let go. */
  rest(active) {
    const now = performance.now()
    for (const [id, s] of this.all) {
      if (active.has(id)) continue
      if (s.video && !s.video.paused) s.video.pause()
      if (this.all.size > 6 && now - s.used > 20000) this.forget(id)
    }
  }
  forget(id) { const s = this.all.get(id); if (!s) return; if (s.video) { s.video.pause(); s.video.removeAttribute('src'); s.video.load() } this.g.drop(s.texture); this.all.delete(id) }
  end() { for (const id of [...this.all.keys()]) this.forget(id) }
}
export { longOf }
