// What a film is made of, and where everything is in time. Nothing here draws.
import { clamp, copy } from './core.js'

let last = 0
export const newId = () => Date.now().toString(36) + (++last).toString(36)
/** `main` plays one after the other. `over` (videos and pictures on top), `texts` and `sounds` have their own time `at`. */
export const emptyFilm = () => ({ v: 1, w: 1920, h: 1080, fps: 30, ground: '#000000', main: [], over: [], texts: [], sounds: [] })
export const tracks = ['texts', 'over', 'main', 'sounds']

/** A clip of a video or picture. `start` and `length` count inside the file, and `speed` tells how fast it runs. */
export const newClip = m => ({ id: newId(), path: m.path, video: m.video, w: m.w, h: m.h, seconds: m.seconds, sound: m.sound, start: 0, length: m.video ? m.seconds : 4, speed: 1, volume: 100, fadeIn: 0, fadeOut: 0, fit: 'contain', x: 0, y: 0, scale: 100, turn: 0, alpha: 100 })
export const longOf = c => c.length !== undefined ? c.length / (c.speed || 1) : c.long

/** Puts every clip in its place. Clips of the main track overlap while one changes into the next. */
export function lay(p) {
  const main = []
  let at = 0
  p.main.forEach((clip, i) => {
    const long = longOf(clip), before = main[i - 1]
    const over = before && clip.change ? Math.min(clip.change.long, long / 2, (before.end - before.at) / 2) : 0
    at -= over
    main.push({ clip, at, end: at + long, over })
    if (before) before.leave = over
    at += long
  })
  const total = Math.max(at, ...['over', 'texts', 'sounds'].flatMap(k => p[k].map(c => c.at + longOf(c))), 0)
  return { main, over: p.over.map(clip => ({ clip, at: clip.at, end: clip.at + longOf(clip) })), total }
}
export const find = (p, id) => { for (const track of tracks) { const n = p[track].findIndex(c => c.id === id); if (n >= 0) return { track, n, clip: p[track][n] } } return null }
/** When a clip starts in the film. */
export const startOf = (p, id) => { const f = find(p, id); return !f ? 0 : f.track === 'main' ? lay(p).main[f.n].at : f.clip.at }

// ---- Movement ----
const moving = ['x', 'y', 'scale', 'turn', 'alpha']
/** Where a clip is and how large, at a moment counted from its own start. */
export function placeAt(c, t) {
  const now = Object.fromEntries(moving.map(k => [k, c[k] ?? (k === 'scale' || k === 'alpha' ? 100 : 0)])), keys = c.keys
  if (!keys?.length) return now
  if (t <= keys[0].t) return { ...now, ...keys[0] }
  if (t >= keys.at(-1).t) return { ...now, ...keys.at(-1) }
  const n = keys.findIndex(k => k.t > t), a = keys[n - 1], b = keys[n], f = (t - a.t) / (b.t - a.t), e = c.even ? f : f * f * (3 - 2 * f)
  return Object.fromEntries(moving.map(k => [k, a[k] + (b[k] - a[k]) * e]))
}
/** Changes the place. A clip that moves gets a key at this moment. */
export function moveClip(c, t, change) {
  if (!c.keys?.length) return Object.assign(c, change)
  const near = c.keys.find(k => Math.abs(k.t - t) < .06)
  if (near) Object.assign(near, change)
  else { c.keys.push({ ...placeAt(c, t), t, ...change }); c.keys.sort((a, b) => a.t - b.t) }
}
/** Ready movements for pictures: a slow way in, out or along. */
export function movement(c, kind) {
  const long = longOf(c), k = (t, scale, x = 0, y = 0) => ({ t, x, y, scale, turn: c.turn || 0, alpha: c.alpha ?? 100 }), s = c.scale || 100
  c.even = true
  c.keys = { none: [], in: [k(0, s), k(long, s * 1.22)], out: [k(0, s * 1.22), k(long, s)], left: [k(0, s * 1.18, .07), k(long, s * 1.18, -.07)], right: [k(0, s * 1.18, -.07), k(long, s * 1.18, .07)], up: [k(0, s * 1.18, 0, .07), k(long, s * 1.18, 0, -.07)] }[kind]
  if (!c.keys.length) { delete c.keys; delete c.even }
  if (kind !== 'none') c.fit = c.fit === 'contain' ? 'cover' : c.fit
}

// ---- Cutting ----
/** Cuts a clip in two. `t` counts from the start of the clip. */
export function cut(p, id, t) {
  const f = find(p, id)
  if (!f || t < .05 || t > longOf(f.clip) - .05) return null
  const a = f.clip, b = copy(a), into = a.length !== undefined
  b.id = newId()
  if (into) { a.length = t * a.speed; b.start += a.length; b.length -= a.length } else { a.long = t; b.long -= t }
  // A picture has no inside, so its second half starts at the beginning again.
  if (into && !a.video && a.path && f.track !== 'sounds') b.start = 0
  if (b.at !== undefined) b.at = a.at + t
  if (a.keys) { const mid = { ...placeAt(a, t), t }; b.keys = [{ ...mid, t: 0 }, ...a.keys.filter(k => k.t > t).map(k => ({ ...k, t: k.t - t }))]; a.keys = [...a.keys.filter(k => k.t < t), mid] }
  a.fadeOut = 0; b.fadeIn = 0
  delete b.change
  p[f.track].splice(f.n + 1, 0, b)
  return b
}
/** Changes how much of a clip is used. `by` is in seconds of the film. */
export function trim(p, id, from, side, by) {
  const f = find(p, id), c = f.clip, free = c.length !== undefined && (c.video || f.track === 'sounds'), speed = c.speed || 1
  if (side === 'end') {
    if (c.length === undefined) c.long = Math.max(.1, from.long + by)
    else c.length = clamp(from.length + by * speed, .1 * speed, free ? c.seconds - from.start : 3600)
    return
  }
  if (free) by = Math.max(by, -from.start / speed)
  if (c.at !== undefined) by = Math.max(by, -from.at)
  by = Math.min(by, longOf(from) - .1)
  if (c.length === undefined) c.long = from.long - by
  else { c.length = from.length - by * speed; if (free) c.start = from.start + by * speed }
  if (c.at !== undefined) c.at = from.at + by
}

/** All that is heard, for the engine. */
export function soundsOf(p) {
  const { main, over } = lay(p), one = (c, at, more = {}) => ({ path: c.path, start: c.start, length: c.length, at, speed: c.speed, volume: c.volume / 100, fade_in: c.fadeIn || 0, fade_out: c.fadeOut || 0, ...more })
  return [
    ...main.filter(({ clip: c }) => c.video && c.sound && c.volume).map(({ clip, at, over, leave }) => one(clip, at, { fade_in: Math.max(clip.fadeIn || 0, over || 0), fade_out: Math.max(clip.fadeOut || 0, leave || 0) })),
    ...over.filter(({ clip: c }) => c.video && c.sound && c.volume).map(({ clip, at }) => one(clip, at)),
    ...p.sounds.filter(c => c.volume).map(c => one(c, c.at)),
  ]
}
/** How loud something is at a moment, from 0 to 1 and above. */
export function loudAt(c, t, long, over = 0, leave = 0) {
  const a = Math.max(c.fadeIn || 0, over), b = Math.max(c.fadeOut || 0, leave)
  return c.volume / 100 * (a ? clamp(t / a, 0, 1) : 1) * (b ? clamp((long - t) / b, 0, 1) : 1)
}

// ---- Subtitles ----
const time = s => { const m = /(?:(\d+):)?(\d+):(\d+)[.,](\d+)/.exec(s); return m ? +(m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +`0.${m[4]}` : NaN }
export function readSubtitles(text) {
  const out = []
  for (const block of text.replace(/\r/g, '').split(/\n\n+/)) {
    const lines = block.split('\n'), n = lines.findIndex(l => l.includes('-->'))
    if (n < 0) continue
    const [from, to] = lines[n].split('-->').map(time), words = lines.slice(n + 1).join('\n').replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim()
    if (words && to > from) out.push({ at: from, long: to - from, text: words })
  }
  return out
}
