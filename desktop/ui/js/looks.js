// Looks: ready colour moods. Each is a small recipe that becomes a table of colours, as .cube files from other programs do.
import { state } from './core.js'

// tone: points of a curve; r, g, b: curves of one colour; sat; mono: weights for black and white;
// dark, light: a tint for shadows and highlights; warm; lift: faded blacks.
const S = {
  none: {},
  clear: { tone: [[0, 0], [.25, .22], [.75, .8], [1, 1]], sat: 1.08 },
  pop: { tone: [[0, 0], [.22, .15], [.78, .87], [1, 1]], sat: 1.28 },
  soft: { tone: [[0, .05], [.5, .55], [1, .97]], sat: .9, warm: .015 },
  airy: { tone: [[0, .06], [.4, .5], [.8, .9], [1, 1]], sat: .92, light: [.01, .015, .03] },
  sunny: { tone: [[0, 0], [.3, .3], [.7, .77], [1, 1]], sat: 1.12, warm: .06, light: [.03, .015, -.03] },
  golden: { tone: [[0, .01], [.5, .53], [1, .99]], sat: 1.05, warm: .1, dark: [.03, .01, -.02], light: [.05, .025, -.05] },
  cool: { tone: [[0, 0], [.25, .23], [.75, .79], [1, 1]], sat: .98, warm: -.06 },
  food: { tone: [[0, 0], [.3, .33], [.7, .78], [1, 1]], sat: 1.22, warm: .035 },
  forest: { tone: [[0, .01], [.3, .26], [.75, .76], [1, .97]], sat: .95, dark: [-.02, .025, 0], light: [.02, .02, -.03], g: [[0, 0], [.5, .52], [1, .98]] },
  sea: { tone: [[0, .01], [.25, .23], [.75, .8], [1, 1]], sat: 1.1, dark: [-.04, .01, .05], light: [0, .01, .015] },
  dusk: { tone: [[0, .02], [.3, .25], [.7, .72], [1, .97]], sat: 1.04, dark: [.02, -.02, .07], light: [.06, .01, -.02] },
  teal: { tone: [[0, 0], [.25, .19], [.75, .81], [1, 1]], sat: 1.05, dark: [-.055, .015, .05], light: [.055, .01, -.055] },
  cinema: { tone: [[0, .03], [.25, .2], [.75, .76], [1, .95]], sat: .86, dark: [-.03, .01, .04], light: [.03, .015, -.02] },
  night: { tone: [[0, 0], [.4, .27], [.8, .76], [1, .96]], sat: .85, warm: -.05, dark: [-.03, 0, .06] },
  neon: { tone: [[0, 0], [.25, .17], [.75, .84], [1, 1]], sat: 1.3, dark: [.05, -.05, .11], light: [-.02, .03, .05] },
  film100: { tone: [[0, .03], [.25, .24], [.75, .8], [1, .98]], sat: 1.06, r: [[0, .01], [.5, .52], [1, .99]], b: [[0, .03], [.5, .48], [1, .95]] },
  film400: { tone: [[0, .05], [.25, .25], [.75, .78], [1, .97]], sat: .96, dark: [-.01, .02, .015], light: [.03, .02, -.02], b: [[0, .04], [.5, .5], [1, .93]] },
  portra: { tone: [[0, .04], [.3, .34], [.7, .76], [1, .98]], sat: .9, warm: .03, light: [.02, .01, -.015], g: [[0, .01], [.5, .505], [1, .985]] },
  chrome: { tone: [[0, .01], [.25, .19], [.7, .73], [1, .97]], sat: .78, dark: [-.01, .01, .02] },
  polaroid: { tone: [[0, .09], [.3, .33], [.7, .74], [1, .94]], sat: .82, warm: .025, dark: [.01, .02, .05], light: [.03, .02, -.04] },
  retro: { tone: [[0, .1], [.5, .52], [1, .9]], sat: .72, warm: .06, dark: [.05, 0, .02], light: [.02, .02, -.06] },
  sepia: { tone: [[0, .04], [.5, .52], [1, .96]], mono: [.33, .5, .17], dark: [.05, .015, -.04], light: [.05, .01, -.09] },
  mono: { mono: [.3, .59, .11] },
  noir: { mono: [.4, .5, .1], tone: [[0, 0], [.28, .13], [.72, .85], [1, 1]] },
  silver: { mono: [.25, .6, .15], tone: [[0, .07], [.5, .55], [1, .97]] },
  redMono: { mono: [.85, .2, -.05], tone: [[0, 0], [.3, .22], [.75, .8], [1, 1]] },
  blueprint: { mono: [.3, .55, .15], tone: [[0, .05], [.5, .5], [1, 1]], dark: [-.05, .0, .12], light: [-.04, 0, .03] },
}
export const looks = Object.keys(S)
const made = new Map()

function line(points) {
  // Straight pieces, rounded by the table itself: 33 steps are finer than these bends.
  return x => { for (let i = 1; i < points.length; i++) if (x <= points[i][0]) { const [a, b] = [points[i - 1], points[i]]; let t = (x - a[0]) / (b[0] - a[0]); const d = (b[1] - a[1]) / (b[0] - a[0]), m0 = i > 1 ? ((a[1] - points[i - 2][1]) / (a[0] - points[i - 2][0]) + d) / 2 : d, m1 = i < points.length - 1 ? ((points[i + 1][1] - b[1]) / (points[i + 1][0] - b[0]) + d) / 2 : d, w = b[0] - a[0], t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * w * m0 + (3 * t2 - 2 * t3) * b[1] + (t3 - t2) * w * m1 } return points.at(-1)[1] }
}
const id = x => x
/** The table of a look, 33 steps each way, red running fastest. */
export function lutOf(name) {
  if (made.has(name)) return made.get(name)
  if (name?.startsWith('cube:')) {
    const own = (state.start.presets?.cubes || []).find(c => 'cube:' + c.id === name)
    if (!own) return null
    const d = Uint8Array.from(atob(own.data), c => c.charCodeAt(0))
    made.set(name, d)
    return d
  }
  const s = S[name]
  if (!s) return null
  const tone = s.tone ? line(s.tone) : id, own = ['r', 'g', 'b'].map(k => s[k] ? line(s[k]) : id), out = new Uint8Array(33 ** 3 * 4)
  let n = 0
  for (let b = 0; b < 33; b++) for (let g = 0; g < 33; g++) for (let r = 0; r < 33; r++) {
    let c = [r / 32, g / 32, b / 32]
    if (s.mono) { const y = c[0] * s.mono[0] + c[1] * s.mono[1] + c[2] * s.mono[2]; c = [y, y, y] }
    if (s.warm) c = [c[0] * (1 + s.warm), c[1], c[2] * (1 - s.warm * 1.2)]
    c = c.map((v, i) => own[i](Math.min(1, Math.max(0, tone(Math.min(1, Math.max(0, v)))))))
    let y = c[0] * .2126 + c[1] * .7152 + c[2] * .0722
    if (s.sat) c = c.map(v => y + (v - y) * s.sat)
    const dark = (1 - y) ** 2 * Math.min(1, y * 6 + .35), light = y * y * Math.min(1, (1 - y) * 5 + .25)
    c.forEach((v, i) => { out[n++] = Math.round(Math.min(1, Math.max(0, v + (s.dark?.[i] || 0) * dark * 1.6 + (s.light?.[i] || 0) * light * 1.3)) * 255) })
    out[n++] = 255
  }
  made.set(name, out)
  return out
}
/** Reads a .cube file into a table of our size. */
export function readCube(text) {
  let size = 0, low = [0, 0, 0], high = [1, 1, 1]
  const v = []
  for (const l of text.split(/\r?\n/)) {
    const w = l.trim().split(/\s+/)
    if (w[0] === 'LUT_3D_SIZE') size = +w[1]
    else if (w[0] === 'LUT_1D_SIZE') throw new Error('1D')
    else if (w[0] === 'DOMAIN_MIN') low = w.slice(1, 4).map(Number)
    else if (w[0] === 'DOMAIN_MAX') high = w.slice(1, 4).map(Number)
    else if (/^[-+.\d]/.test(w[0]) && w.length >= 3) v.push(+w[0], +w[1], +w[2])
  }
  if (size < 2 || size > 129 || v.length !== size ** 3 * 3 || v.some(Number.isNaN)) throw new Error('.cube')
  const out = new Uint8Array(33 ** 3 * 4), at = (r, g, b, k) => v[((b * size + g) * size + r) * 3 + k]
  let n = 0
  for (let b = 0; b < 33; b++) for (let g = 0; g < 33; g++) for (let r = 0; r < 33; r++) {
    const p = [r, g, b].map((x, k) => Math.min(size - 1, Math.max(0, (x / 32 - low[k]) / (high[k] - low[k]) * (size - 1)))), i = p.map(x => Math.min(size - 2, Math.floor(x))), f = p.map((x, k) => x - i[k])
    for (let k = 0; k < 3; k++) {
      let s = 0
      for (let c = 0; c < 8; c++) { const d = [c & 1, c >> 1 & 1, c >> 2]; s += at(i[0] + d[0], i[1] + d[1], i[2] + d[2], k) * d.reduce((w, on, a) => w * (on ? f[a] : 1 - f[a]), 1) }
      out[n++] = Math.round(Math.min(1, Math.max(0, s)) * 255)
    }
    out[n++] = 255
  }
  return out
}
export const forget = name => made.delete(name)
