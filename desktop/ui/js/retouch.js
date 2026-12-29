// Mending: spots that take over the texture of a place nearby, and cutting something out of its background.
import { clamp } from './core.js'

/** Painted lines on a mask. Each has {points, size, soft, erase}, with sizes as parts of the height. */
export function strokes(x, list, w, h) {
  for (const s of list) {
    const r = s.size * h / 2, soft = clamp((s.soft ?? 50) / 100, .02, 1), v = s.erase ? 0 : 255
    const dot = (px, py) => {
      const g = x.createRadialGradient(px, py, r * (1 - soft), px, py, r)
      g.addColorStop(0, `rgba(${v},${v},${v},1)`); g.addColorStop(.5, `rgba(${v},${v},${v},.5)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`)
      x.fillStyle = g
      x.fillRect(px - r, py - r, r * 2, r * 2)
    }
    along(s.points, w, h, Math.max(.7, r * (soft > .5 ? .22 : .14)), dot)
  }
}
/** Goes along a painted line in even steps. */
export function along(points, w, h, step, work) {
  let [x, y] = [points[0] * w, points[1] * h], left = 0
  work(x, y)
  for (let i = 2; i < points.length; i += 2) {
    const nx = points[i] * w, ny = points[i + 1] * h, d = Math.hypot(nx - x, ny - y)
    let t = step - left
    for (; t <= d; t += step) work(x + (nx - x) * t / d, y + (ny - y) * t / d)
    left = d - (t - step);
    [x, y] = [nx, ny]
  }
}

const ring = (n, r) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 2 * Math.PI) * r, Math.sin(i / n * 2 * Math.PI) * r])
/** Looks for a place whose edge fits around the spot and that is calm inside. Sizes are parts of the height. */
export function findSource(canvas, x, y, r, avoid = []) {
  const { width: w, height: h } = canvas, c = canvas.getContext('2d', { willReadFrequently: true }), R = r * h, far = Math.ceil(R * 6 + 4)
  const left = clamp(Math.floor(x * w - far), 0, w), top = clamp(Math.floor(y * h - far), 0, h), right = clamp(Math.ceil(x * w + far), 0, w), end = clamp(Math.ceil(y * h + far), 0, h)
  if (right - left < 3 || end - top < 3) return [r * 2.5 * h / w, 0]
  const d = c.getImageData(left, top, right - left, end - top).data, wide = right - left
  const px = (a, b) => ((clamp(Math.round(b), top, end - 1) - top) * wide + clamp(Math.round(a), left, right - 1) - left) * 4
  const edge = ring(28, R * 1.12), inner = [...ring(10, R * .35), ...ring(16, R * .75)], here = edge.map(([a, b]) => px(x * w + a, y * h + b))
  let best = null, least = Infinity
  for (const far of [2.15, 2.9, 3.9, 5]) for (let i = 0; i < 20; i++) {
    const a = i / 20 * 2 * Math.PI + far, dx = Math.cos(a) * R * far, dy = Math.sin(a) * R * far, sx = x * w + dx, sy = y * h + dy
    if (sx - R < 0 || sy - R < 0 || sx + R > w || sy + R > h) continue
    if (avoid.some(s => Math.hypot(s.x * w - sx, s.y * h - sy) < s.r * h + R * .8)) continue
    let sum = 0
    const mean = [0, 0, 0], diffs = []
    edge.forEach(([ex, ey], k) => { const p = px(sx + ex, sy + ey), q = here[k], e = [0, 1, 2].map(j => d[q + j] - d[p + j]); diffs.push(e); e.forEach((v, j) => { mean[j] += v / 28 }) })
    diffs.forEach(e => e.forEach((v, j) => { sum += (v - mean[j]) ** 2 }))
    sum += mean.reduce((s, v) => s + v * v, 0) * 4
    // Something that stands out inside would be copied along.
    let y0 = 0, y2 = 0
    inner.forEach(([ex, ey]) => { const p = px(sx + ex, sy + ey), l = d[p] * .3 + d[p + 1] * .6 + d[p + 2] * .1; y0 += l; y2 += l * l })
    sum += (y2 / inner.length - (y0 / inner.length) ** 2) * 14
    sum *= 1 + far * .05
    if (sum < least) { least = sum; best = [dx / w, dy / h] }
  }
  return best || [x > .5 ? -r * 2.5 * h / w : r * 2.5 * h / w, 0]
}

/** Mends spots {kind: heal | clone | eye, x, y, r, dx, dy} on a canvas, one after the other. */
export function paintSpots(canvas, spots) {
  const { width: w, height: h } = canvas, c = canvas.getContext('2d', { willReadFrequently: true })
  for (const s of spots) {
    const R = Math.max(1.5, s.r * h), cx = s.x * w, cy = s.y * h, left = Math.floor(cx - R - 1), top = Math.floor(cy - R - 1), n = Math.ceil(R * 2 + 3)
    const to = c.getImageData(left, top, n, n), a = to.data
    if (s.kind === 'eye') {
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = (j * n + i) * 4, d = Math.hypot(left + i - cx, top + j - cy) / R
        if (d > 1) continue
        const other = (a[k + 1] + a[k + 2]) / 2, red = clamp((a[k] / (other + 12) - 1.35) * 3, 0, 1) * clamp((1 - d) * 4, 0, 1)
        a[k] += (other * .9 - a[k]) * red
        a[k + 1] *= 1 - .15 * red; a[k + 2] *= 1 - .15 * red
      }
      c.putImageData(to, left, top)
      continue
    }
    const ox = Math.round(s.dx * w), oy = Math.round(s.dy * h), b = c.getImageData(left + ox, top + oy, n, n).data
    const grid = 14, fix = new Float32Array((grid + 1) ** 2 * 3)
    if (s.kind === 'heal') {
      // The difference of both edges, spread smoothly over the inside.
      const edge = ring(40, R).map(([ex, ey]) => {
        const e = [ex, ey, 0, 0, 0]
        let m = 0
        for (const f of [.94, 1]) { const i = clamp(Math.round(cx + ex * f - left), 0, n - 1), j = clamp(Math.round(cy + ey * f - top), 0, n - 1), k = (j * n + i) * 4; if (a[k + 3] && b[k + 3]) { m++; for (let q = 0; q < 3; q++) e[2 + q] += a[k + q] - b[k + q] } }
        if (m) for (let q = 0; q < 3; q++) e[2 + q] /= m
        return m ? e : null
      }).filter(Boolean)
      for (let j = 0; j <= grid; j++) for (let i = 0; i <= grid; i++) {
        const x = (i / grid * 2 - 1) * R, y = (j / grid * 2 - 1) * R
        let sum = 0
        const v = [0, 0, 0]
        for (const e of edge) { const k = 1 / ((x - e[0]) ** 2 + (y - e[1]) ** 2 + R * R * .004); sum += k; for (let q = 0; q < 3; q++) v[q] += e[2 + q] * k }
        for (let q = 0; q < 3; q++) fix[(j * (grid + 1) + i) * 3 + q] = v[q] / (sum || 1)
      }
    }
    const soft = s.kind === 'clone' ? .55 : .8
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = left + i - cx, y = top + j - cy, d = Math.hypot(x, y) / R, k = (j * n + i) * 4
      if (d >= 1 || !b[k + 3]) continue
      const t = clamp((1 - d) / (1 - soft), 0, 1), m = t * t * (3 - 2 * t)
      const gx = clamp((x / R + 1) / 2 * grid, 0, grid - .001), gy = clamp((y / R + 1) / 2 * grid, 0, grid - .001), ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy, g = (iy * (grid + 1) + ix) * 3, u = g + (grid + 1) * 3
      for (let q = 0; q < 3; q++) {
        const f = (fix[g + q] * (1 - fx) + fix[g + 3 + q] * fx) * (1 - fy) + (fix[u + q] * (1 - fx) + fix[u + 3 + q] * fx) * fy
        a[k + q] += (b[k + q] + f - a[k + q]) * m
      }
    }
    c.putImageData(to, left, top)
  }
}

/** What stays of a picture: white stays, black goes. Steps are taken one after the other. */
export function cutMask(little, cut) {
  const { width: w, height: h } = little, c = document.createElement('canvas')
  c.width = w; c.height = h
  const x = c.getContext('2d', { willReadFrequently: true })
  x.fillStyle = '#fff'
  x.fillRect(0, 0, w, h)
  let data
  for (const s of cut.steps) {
    if (s.kind === 'brush') { strokes(x, [s], w, h); continue }
    if (s.kind === 'invert') { x.globalCompositeOperation = 'difference'; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over'; continue }
    data ||= little.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data
    const seeds = []
    if (s.kind === 'edges') { for (let i = 0; i < w; i += 3) seeds.push(i, i + (h - 1) * w); for (let j = 0; j < h; j += 3) seeds.push(j * w, j * w + w - 1) } else seeds.push(clamp(Math.round(s.y * h), 0, h - 1) * w + clamp(Math.round(s.x * w), 0, w - 1))
    const gone = flood(data, w, h, seeds, s.tolerance, s.kind === 'edges'), m = x.getImageData(0, 0, w, h)
    for (let i = 0; i < gone.length; i++) if (gone[i]) { const v = s.back ? Math.max(m.data[i * 4], gone[i]) : Math.min(m.data[i * 4], 255 - gone[i]); m.data[i * 4] = m.data[i * 4 + 1] = m.data[i * 4 + 2] = v }
    x.putImageData(m, 0, 0)
  }
  const soft = (cut.soft ?? 20) / 100 * 5
  if (soft > .2) { const o = document.createElement('canvas'); o.width = w; o.height = h; const y = o.getContext('2d'); y.filter = `blur(${soft}px)`; y.drawImage(c, 0, 0); y.filter = 'none'; if (y.filter === undefined) return c; return o }
  return c
}
/** All that hangs together with the seeds and looks like them, or like its neighbour. */
function flood(d, w, h, seeds, tolerance, edges) {
  const out = new Uint8Array(w * h), stack = [], limit = 6 + tolerance * 1.9, step = 4 + tolerance * .32
  let mean = [0, 0, 0]
  if (!edges) mean = [0, 1, 2].map(q => d[seeds[0] * 4 + q])
  else {
    // The colour that most of the rim has. Seeds that differ belong to something that touches the rim.
    const bins = new Map()
    for (const s of seeds) { const k = (d[s * 4] >> 4) << 8 | (d[s * 4 + 1] >> 4) << 4 | d[s * 4 + 2] >> 4; const b = bins.get(k) || [0, 0, 0, 0]; b[0]++; for (let q = 0; q < 3; q++) b[q + 1] += d[s * 4 + q]; bins.set(k, b) }
    const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0]
    mean = [1, 2, 3].map(q => top[q] / top[0])
  }
  const off = i => Math.hypot(d[i * 4] - mean[0], d[i * 4 + 1] - mean[1], d[i * 4 + 2] - mean[2])
  for (const s of seeds) if (!out[s] && off(s) < limit) { out[s] = 255; stack.push(s) }
  while (stack.length) {
    const i = stack.pop(), x = i % w
    for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (n < 0 || n >= out.length || out[n]) continue
      const o = off(n)
      if (o < limit || (o < limit * 1.8 && Math.abs(d[n * 4] - d[i * 4]) + Math.abs(d[n * 4 + 1] - d[i * 4 + 1]) + Math.abs(d[n * 4 + 2] - d[i * 4 + 2]) < step)) { out[n] = 255; stack.push(n) }
    }
  }
  return out
}
