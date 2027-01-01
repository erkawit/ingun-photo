// The film editor: preview, tools and timeline.
import { api, button, choice, clamp, clock, copy, dialog, endOf, failed, field, folderOf, h, icon, join, menu, nameOf, Past, safely, saveSettings, select, slider, state, stemOf, t, toast, toggle, url } from './core.js'
import { drop, push } from './app.js'
import { FLAT } from './gl.js'
import { looks } from './looks.js'
import { FilmPainter, Sources, changeIcons, changes, clipMotions, fitted, motionTime, textMotions, wordsReady, writeFilm } from './film-draw.js'
import { cut, emptyFilm, find, lay, longOf, loudAt, moveClip, movement, newClip, newId, placeAt, readSubtitles, soundsOf, startOf, trim } from './film-model.js'
import { applyStyle, drawLayer, fontsReady, handles, hits, shapes, stickerList, styleSample, textStyles } from './layers.js'
import { adjusters, colourPick, textSettings } from './photo.js'
import { itemsFrom, pick, soundEnds } from './pick.js'
import { playable } from './viewer.js'
import { writeCanvas } from './photo-save.js'

const HIGH = { main: 62, over: 44, texts: 30, sounds: 40 }
const sizes = [['16:9', 1920, 1080], ['9:16', 1080, 1920], ['1:1', 1080, 1080], ['4:5', 1080, 1350], ['4:3', 1440, 1080], ['21:9', 2520, 1080]]

export async function openFilm(items = [], path = null) {
  let p = emptyFilm(), chosen = null, tool = 'media', now = 0, playing = false, zoom = 60, dirty = false, place = lay(p), queued = false, busy = false, past
  const name = () => path ? stemOf(path) : t('newVideo')
  let alive = true, film, sources, keeping
  const canvas = h('canvas'), over = h('div.overlay'), wait = h('div.making'), stage = h('div.stage', canvas, over, wait), panel = h('aside.panel'), rail = h('nav.rail', { 'aria-label': t('tools') }), title = h('b'), about = h('small')
  const playButton = button('play', t('play'), () => play(!playing), { only: true, key: 'Space', cls: 'main round' }), time = h('span.clock'), under = h('div.under')
  const line = h('div.line'), lanes = h('div.lanes', line), head = h('div.playhead', h('i')), ruler = h('canvas.ruler'), sheet = h('div.sheet', ruler, lanes, head), timeline = h('div.timeline', { tabIndex: -1 }, sheet)
  const undo = button('undo-2', t('undo'), () => past.go(-1), { only: true, key: 'Ctrl+Z' }), redo = button('redo-2', t('redo'), () => past.go(1), { only: true, key: 'Ctrl+Y' })
  const el = h('section.page.editor.filming', h('div.top', button('arrow-left', t('back'), () => leave().then(ok => ok !== false && drop(page)), { only: true, key: 'Escape' }), h('div.name', title, about), undo, redo, button('ellipsis', t('more'), e => menu(e.currentTarget, more()), { only: true }), button('save', t('saveProject'), () => saveProject(), { key: 'Ctrl+S' }), button('share', t('export'), () => exportFilm(), { cls: 'main', key: 'Ctrl+E' })),
    h('div.middle', rail, h('div.center', stage, under), panel), timeline)
  const page = push({ el, keys, leave, space: true, title: () => name(), drop: paths => addPaths(paths), end: () => { play(false); alive = false; sources?.end(); film?.end(); watcher.disconnect(); clearTimeout(keeping) } })
  const watcher = new ResizeObserver(() => { draw(); drawTimeline() })
  try { film = new FilmPainter(canvas) } catch { drop(page); return toast(t('noGraphics')) }
  film.painter.onrestored = () => { film.words.clear(); draw() }
  sources = new Sources(film.painter, () => draw(), done => { wait.textContent = done < 1 ? t('preparing', Math.round(done * 100)) : '' }, playable)

  // ---- Changes ----
  const refresh = () => { place = lay(p); draw(); drawTimeline() }
  const kept = () => {
    if (past.keep()) { dirty = true; clearTimeout(keeping); keeping = setTimeout(() => api('autosave', { project: p, path }).catch(() => { }), 1200) }
    refresh()
  }
  past = new Past(() => p, v => { p = v; if (chosen && !find(p, chosen)) chosen = null; dirty = true; wordsReady(p).then(draw); refresh(); show(tool) })
  past.change = () => { undo.disabled = !past.canUndo; redo.disabled = !past.canRedo }
  past.change()
  const picked = () => chosen && find(p, chosen)
  function choose(id, then) {
    chosen = id
    const f = picked()
    if (then !== false && f) show(f.track === 'sounds' ? 'clip' : f.track === 'texts' ? (f.clip.layer.kind === 'text' ? 'text' : 'stickers') : ['clip', 'adjust', 'looks', 'motion', 'change', 'key'].includes(tool) ? tool : 'clip')
    else show(tool)
    draw(); drawTimeline()
  }

  // ---- Bringing things in ----
  async function mediaOf(i) {
    if (i.video) { const v = await api('probe', { path: i.path }); return { path: i.path, video: v.w > 0, w: v.w, h: v.h, seconds: v.seconds, sound: v.sound, fps: v.fps } }
    const img = new Image()
    img.src = url.view(i.path, i.modified)
    await img.decode()
    return { path: i.path, video: false, w: img.naturalWidth || 1000, h: img.naturalHeight || 1000, seconds: 0, sound: false }
  }
  async function add(list, onTop) {
    const first = !p.main.length && !p.over.length
    const media = await Promise.all(list.map(i => mediaOf(i).catch(() => { toast(t('cannotShow', endOf(i.path).toUpperCase())); return null })))
    let last
    media.filter(Boolean).forEach((m, n) => {
      if (first && n === 0) {
        const r = m.w / m.h, best = sizes.reduce((a, b) => Math.abs(Math.log(b[1] / b[2] / r)) < Math.abs(Math.log(a[1] / a[2] / r)) ? b : a)
        ;[, p.w, p.h] = best
        if (m.fps > 45) p.fps = 60; else if (m.fps > 0 && m.fps < 25.5) p.fps = m.fps < 24.5 ? 24 : 25
      }
      last = newClip(m)
      if (!m.video && Math.abs(Math.log(m.w / m.h / (p.w / p.h))) < .5) last.fit = 'cover'
      if (onTop) { Object.assign(last, { at: now, scale: 45, x: .24, y: -.22 }); p.over.push(last) } else {
        const at = place.main.findIndex(c => now < c.end - .01), n0 = at < 0 ? p.main.length : at + 1
        p.main.splice(n0 + n, 0, last)
      }
    })
    if (last) { chosen = last.id; kept(); show('media') }
  }
  async function addSounds(paths) {
    for (const s of paths) {
      try {
        const v = await api('probe', { path: s })
        if (!v.sound) { toast(t('noSoundIn', nameOf(s))); continue }
        p.sounds.push({ id: newId(), path: s, at: now, start: 0, length: v.seconds, seconds: v.seconds, speed: 1, volume: 80, fadeIn: 0, fadeOut: 1 })
        chosen = p.sounds.at(-1).id
      } catch (e) { failed(e) }
    }
    kept(); show('clip')
  }
  async function addPaths(paths) {
    const heard = paths.filter(x => soundEnds.includes(endOf(x))), words = paths.filter(x => /\.(srt|vtt)$/i.test(x)), rest = paths.filter(x => !heard.includes(x) && !words.includes(x))
    if (rest.length) await add(await itemsFrom(rest))
    if (heard.length) await addSounds(heard)
    for (const w of words) await addSubtitles(w)
  }
  async function addSubtitles(file) {
    const list = readSubtitles(await api('read-text', { path: file }))
    if (!list.length) return toast(t('nothingFound'))
    for (const s of list) p.texts.push({ id: newId(), at: s.at, long: s.long, motion: 'none', layer: { ...textLayer(), text: s.text, size: .055, y: .88, back: null, stroke: 8, strokeColor: '#000000' } })
    kept(); toast(t('subtitlesAdded', list.length))
  }
  const textLayer = () => ({ kind: 'text', text: t('yourText'), font: 'Anuphan', size: .1, bold: true, align: 'center', x: .5, y: .5, turn: 0, alpha: 100, ...textStyles[0] })
  function addLayer(layer, motion = 'fade') {
    const l = { id: newId(), at: now, long: 3, motion, layer: { x: .5, y: .5, turn: 0, alpha: 100, ...layer } }
    p.texts.push(l)
    wordsReady(p).then(draw)
    chosen = l.id
    kept(); show(layer.kind === 'text' ? 'text' : 'stickers')
  }

  // ---- The preview ----
  let shown = { left: 0, top: 0, w: 1, h: 1 }
  const local = c => now - startOf(p, c.id)
  const boxOf = c => { const a = placeAt(c, clamp(local(c), 0, longOf(c))), [w, g] = fitted(c, c.w, c.h, p.w, p.h); return { kind: 'clip', x: .5 + a.x, y: .5 + a.y, w: w * a.scale / 100 / p.h, h: g * a.scale / 100 / p.h, turn: a.turn } }
  const visible = f => f && f.track !== 'sounds' && now >= startOf(p, f.clip.id) - .001 && now <= startOf(p, f.clip.id) + longOf(f.clip) + .001
  const target = () => { const f = picked(); return playing || !visible(f) || f.clip.locked || f.clip.hidden ? null : f.track === 'texts' ? f.clip.layer : boxOf(f.clip) }
  const drawHandles = handles(over, () => shown, target, c => {
    const f = picked()
    if (f.track === 'texts') Object.assign(f.clip.layer, c)
    else {
      const l = local(f.clip), a = placeAt(f.clip, l), b = boxOf(f.clip)
      moveClip(f.clip, l, c.w ? { scale: clamp(a.scale * c.w / b.w, 2, 2000) } : c)
    }
    draw()
  }, () => { kept(); show(tool) })
  function draw() { if (!queued && alive) { queued = true; requestAnimationFrame(() => { queued = false; if (alive) paint() }) } }
  function paint() {
    const sw = stage.clientWidth - 24, sh = stage.clientHeight - 20, k = Math.min(sw / p.w, sh / p.h)
    if (k <= 0) return
    const w = p.w * k, g = p.h * k, dots = Math.min(1, k * devicePixelRatio)
    shown = { left: (stage.clientWidth - w) / 2, top: (stage.clientHeight - g) / 2, w, h: g }
    Object.assign(canvas.style, { left: shown.left + 'px', top: shown.top + 'px', width: w + 'px', height: g + 'px' })
    follow()
    if (!film.painter.lost) film.paint(p, Math.min(now, Math.max(0, place.total - .001)), Math.max(2, Math.round(p.w * dots)), Math.max(2, Math.round(p.h * dots)), c => sources.texture(c))
    drawHandles()
    time.textContent = `${clock(now, true)} / ${clock(place.total, true)}`
    head.style.transform = `translateX(${LEFT + now * zoom}px)`
    about.textContent = `${p.w} × ${p.h} · ${p.fps} fps`
    title.textContent = name() + (dirty ? ' •' : '')
  }
  /** Brings all videos and sounds to this moment. */
  function follow() {
    const active = new Set(), at = Math.min(now, Math.max(0, place.total - .001))
    let ready = true
    const one = (c, from, end, o, l) => {
      const soon = at < from
      if (at >= end || from - at > 1.5) return
      const s = sources.get(c)
      active.add(c.id)
      const t = Math.max(0, at - from)
      if (s.video) sources.follow(s, c.start + t * c.speed, playing && !soon, c.speed, loudAt(c, t, end - from, o, l))
      if (!soon && !s.dead && (!s.ready || s.video && s.video.readyState < 2) && !s.missing) ready = false
    }
    place.main.forEach(m => one(m.clip, m.at, m.end, m.over, m.leave))
    place.over.forEach(m => one(m.clip, m.at, m.end))
    p.sounds.forEach(c => one(c, c.at, c.at + longOf(c)))
    sources.rest(active)
    return ready
  }
  let was = 0
  function play(yes) {
    if (yes && !place.total) return
    if (yes && now >= place.total - .05) now = 0
    playing = yes
    playButton.replaceChildren(icon(yes ? 'pause' : 'play'))
    was = performance.now()
    if (yes) tick(); else { draw(); drawTimeline() }
  }
  function tick() {
    if (!playing || !alive) return
    const t = performance.now(), by = (t - was) / 1000
    was = t
    // The film waits while a video is still loading.
    if (follow()) now += Math.min(by, .25)
    if (now >= place.total) { now = place.total; paint(); return play(false) }
    paint()
    const x = LEFT + now * zoom, view = timeline
    if (x > view.scrollLeft + view.clientWidth - 60) view.scrollLeft = x - 80
    requestAnimationFrame(tick)
  }
  const seek = t => { now = clamp(t, 0, place.total); if (playing) was = performance.now(); draw() }
  watcher.observe(stage)
  const spot = e => { const b = stage.getBoundingClientRect(); return [(e.clientX - b.left - shown.left) / shown.w, (e.clientY - b.top - shown.top) / shown.h] }
  stage.addEventListener('pointerdown', e => {
    if (e.button || playing) return
    const [x, y] = spot(e), shape = p.w / p.h, here = c => now >= startOf(p, c.id) && now < startOf(p, c.id) + longOf(c)
    const free = c => here(c) && !c.locked && !c.hidden
    const hit = [...p.texts].reverse().find(l => free(l) && hits(l.layer, x, y, shape)) || [...p.over].reverse().find(c => free(c) && hits(boxOf(c), x, y, shape)) || place.main.findLast(m => free(m.clip) && hits(boxOf(m.clip), x, y, shape))?.clip
    if (hit?.id !== chosen) choose(hit?.id || null)
    if (!hit) return
    const f = picked(), from = f.track === 'texts' ? { x: f.clip.layer.x, y: f.clip.layer.y } : placeAt(f.clip, local(f.clip))
    let moved = false
    const m = v => {
      const [a, b] = spot(v)
      if (!moved && Math.hypot((a - x) * shown.w, (b - y) * shown.h) < 4) return
      moved = true
      const mid = f.track === 'texts' ? .5 : 0, to = { x: from.x + a - x, y: from.y + b - y }
      // Shift keeps it on one line; a clip or words can also keep their height.
      if (f.clip.lockY) to.y = from.y
      else if (v.shiftKey) { if (Math.abs(a - x) * shown.w > Math.abs(b - y) * shown.h) to.y = from.y; else to.x = from.x }
      if (Math.abs(to.x - mid) < .012) to.x = mid
      if (Math.abs(to.y - mid) < .012 && !f.clip.lockY) to.y = mid
      guides(to.x === mid, to.y === mid)
      f.track === 'texts' ? Object.assign(f.clip.layer, to) : moveClip(f.clip, local(f.clip), to)
      draw()
    }, u = () => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); guides(); if (moved) { kept(); show(tool) } }
    addEventListener('pointermove', m); addEventListener('pointerup', u)
  })
  stage.addEventListener('dblclick', () => { if (picked()?.track === 'texts') panel.querySelector('textarea')?.focus() })
  /** Lines through the middle of the picture while something is dragged. They are bright when it sits on them. */
  const across = h('i.guide.across', { hidden: true }), upDown = h('i.guide.updown', { hidden: true })
  over.append(across, upDown)
  function guides(x, y) {
    const on = x !== undefined
    across.hidden = upDown.hidden = !on
    if (!on) return
    Object.assign(upDown.style, { left: shown.left + shown.w / 2 + 'px', top: shown.top + 'px', height: shown.h + 'px' })
    Object.assign(across.style, { top: shown.top + shown.h / 2 + 'px', left: shown.left + 'px', width: shown.w + 'px' })
    upDown.classList.toggle('on', x); across.classList.toggle('on', y)
  }
  // The wheel over the chosen words or clip makes them larger or smaller.
  stage.addEventListener('wheel', e => {
    const f = picked(), l = target()
    if (!l || e.ctrlKey) return
    e.preventDefault()
    const k = Math.exp(-e.deltaY / 500)
    if (f.track === 'texts') f.clip.layer.size = clamp(f.clip.layer.size * k, .01, 3)
    else { const at = local(f.clip); moveClip(f.clip, at, { scale: clamp(placeAt(f.clip, at).scale * k, 2, 2000) }) }
    draw(); clearTimeout(wheeling); wheeling = setTimeout(() => { kept(); show(tool) }, 400)
  }, { passive: false })
  let wheeling

  // ---- The timeline ----
  const LEFT = 14
  const act = (ic, text, run, key) => button(ic, text, run, { only: true, key })
  const zoomBar = h('input.loud', { type: 'range', min: 0, max: 100, 'aria-label': t('timelineZoom'), title: t('timelineZoom'), oninput: () => setZoom(4 * 100 ** (zoomBar.value / 100)) })
  under.append(act('scissors', t('splitClip'), () => split(), 'S'), act('copy', t('duplicate'), () => twin(), 'Ctrl+D'), act('trash-2', t('delete'), () => remove(), 'Delete'), h('i.sep'), act('skip-back', t('toStart'), () => seek(0), 'Home'), act('step-back', t('frameStep'), () => seek(now - 1 / p.fps), ','), playButton, act('step-forward', t('frameStep'), () => seek(now + 1 / p.fps), '.'), time, h('i.sep'), act('camera', t('snapshot'), () => snapshot()), h('span.grow'), act('chevrons-left-right-ellipsis', t('fit'), () => fitTime()), zoomBar)
  function setZoom(z, x = LEFT + now * zoom - timeline.scrollLeft) {
    const t = (timeline.scrollLeft + x - LEFT) / zoom
    zoom = clamp(z, 2, 500)
    drawTimeline()
    timeline.scrollLeft = t * zoom + LEFT - x
    paint()
  }
  const fitTime = () => setZoom(Math.max(4, (timeline.clientWidth - 60) / Math.max(4, place.total)))
  timeline.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY * .003), e.clientX - timeline.getBoundingClientRect().left) } else if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX) && timeline.scrollHeight <= timeline.clientHeight + 2) { e.preventDefault(); timeline.scrollLeft += e.deltaY } }, { passive: false })
  timeline.addEventListener('scroll', () => drawRuler())
  timeline.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('.clip,.change')) return
    if (!e.target.closest('.ruler,.playhead')) choose(null)
    const at = v => { const b = timeline.getBoundingClientRect(); seek((v.clientX - b.left + timeline.scrollLeft - LEFT) / zoom) }
    pull(e, at); at(e)
  })
  const pull = (e, move, end) => { const u = v => { removeEventListener('pointermove', move); removeEventListener('pointerup', u); end?.(v) }; addEventListener('pointermove', move); addEventListener('pointerup', u) }
  function drawRuler() {
    const w = timeline.clientWidth, d = devicePixelRatio, x = ruler.getContext('2d'), s = getComputedStyle(el), from = timeline.scrollLeft
    ruler.width = w * d; ruler.height = 24 * d
    ruler.style.width = w + 'px'
    x.scale(d, d); x.font = '11px Anuphan'; x.fillStyle = s.getPropertyValue('--soft'); x.strokeStyle = s.getPropertyValue('--line')
    const step = [.1, .2, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(v => v * zoom > 62) || 1200
    x.beginPath()
    for (let t = Math.floor(from / zoom / step) * step; LEFT + t * zoom - from < w; t += step) {
      const a = LEFT + t * zoom - from
      if (t >= -1e-6) x.fillText(clock(t + 1e-6, step < 1), a + 4, 15)
      for (let k = 0; k < 5; k++) { const b = a + k * step * zoom / 5; x.moveTo(b, k ? 19 : 6); x.lineTo(b, 24) }
    }
    x.stroke()
  }
  /** Puts things that overlap into rows below each other. */
  const rows = list => { const ends = []; return list.map(c => { let n = ends.findIndex(e => c.at >= e - .001); if (n < 0) n = ends.length; ends[n] = c.at + longOf(c); return n }) }
  const tiles = new Map()
  function drawTimeline() {
    const seen = new Set(), wide = Math.max(timeline.clientWidth, LEFT * 2 + place.total * zoom + 200)
    sheet.style.width = wide + 'px'
    let y = 6
    lanes.querySelectorAll('.lane,.change').forEach(l => l.remove())
    const put = (track, list) => {
      const own = rows(list), n = Math.max(1, ...own.map(r => r + 1)), high = HIGH[track]
      if (track !== 'main' && !list.length) return
      for (let i = 0; i < n; i++) lanes.append(h('div.lane.' + track, { style: { top: y + i * (high + 4) + 'px', height: high + 'px' } }))
      list.forEach((c, i) => clipView(c, track, track === 'main' ? place.main[i].at : c.at, y + own[i] * (high + 4), high, seen))
      y += n * (high + 4) + 4
    }
    put('texts', p.texts)
    put('over', p.over)
    const mainAt = y
    // The main track is one row, whatever overlaps.
    lanes.append(h('div.lane.main', { style: { top: y + 'px', height: HIGH.main + 'px' } }, !p.main.length && h('button.link', { onclick: () => addFromLibrary() }, t('startHint'))))
    place.main.forEach(m => clipView(m.clip, 'main', m.at, y, HIGH.main, seen))
    place.main.forEach((m, i) => { if (i) lanes.append(h('button.change' + (m.clip.change ? '.on' : ''), { style: { left: LEFT + (m.at + m.over / 2) * zoom - 11 + 'px', top: mainAt + HIGH.main / 2 - 11 + 'px' }, title: t('transition'), 'aria-label': t('transition'), onclick: () => { chosen = m.clip.id; seek(m.at + m.over / 2); show('change'); drawTimeline() } }, icon(m.clip.change ? 'blend' : 'plus', 13))) })
    y += HIGH.main + 8
    put('sounds', p.sounds)
    lanes.style.height = y + 'px'
    for (const [id, v] of tiles) if (!seen.has(id)) { v.remove(); tiles.delete(id) }
    zoomBar.value = Math.log(zoom / 4) / Math.log(100) * 100
    zoomBar.style.setProperty('--b', zoomBar.value + '%')
    drawRuler()
  }
  function clipView(c, track, at, y, high, seen) {
    seen.add(c.id)
    let v = tiles.get(c.id)
    if (!v || v.track !== track) {
      v?.remove()
      v = h('div.clip.' + track, h('canvas'), h('span'), h('b.from'), h('b.to'))
      v.track = track
      v.addEventListener('pointerdown', e => grab(e, c.id, track))
      v.addEventListener('contextmenu', e => { e.preventDefault(); choose(c.id); menu(e, clipMenu()) })
      v.addEventListener('dblclick', () => { if (track === 'texts') panel.querySelector('textarea')?.focus() })
      tiles.set(c.id, v); lanes.append(v)
    }
    const w = Math.max(6, longOf(c) * zoom - 1)
    v.classList.toggle('on', c.id === chosen)
    v.classList.toggle('off', !!c.hidden)
    Object.assign(v.style, { left: LEFT + at * zoom + 'px', top: y + 'px', width: w + 'px', height: high + 'px' })
    v.children[1].replaceChildren(...[c.locked && icon('lock', 12), c.hidden && icon('eye-off', 12), c.speed && c.speed !== 1 && `${+c.speed.toFixed(2)}× `, c.keys?.length && icon('move', 12), (c.adj || c.look) && icon('sliders-horizontal', 12), c.video && !c.volume && icon('volume-x', 12), track === 'texts' ? (c.layer.text || t(c.layer.kind === 'shape' ? 'shape_' + c.layer.shape : 'picture')).split('\n')[0] : nameOf(c.path)].filter(Boolean))
    if (track !== 'texts') fillClip(v, c, w, high, track)
  }
  const strips = new Map(), waves = new Map()
  function fillClip(v, c, w, high, track) {
    const key = [c.path, c.start, c.length, c.speed, Math.round(w), c.volume > 0].join('|')
    if (v.key === key) return
    const n = clamp(Math.ceil((c.seconds || 1) / 2), 4, 60)
    let art
    if (track === 'sounds') { art = waves.get(c.path); if (!art) { waves.set(c.path, art = { }); fetch(url.peaks(c.path)).then(r => r.arrayBuffer()).then(b => { art.data = new Uint8Array(b); if (alive) drawTimeline() }).catch(() => { }) } if (!art.data) return }
    else {
      art = strips.get(c.path + (c.still ?? ''))
      if (!art) { strips.set(c.path + (c.still ?? ''), art = { img: new Image() }); art.img.onload = () => { art.ready = true; if (alive) drawTimeline() }; art.img.src = c.video ? url.strip(c.path, n, c.seconds) : c.still !== undefined ? url.still(c.path, c.still) : url.thumb({ path: c.path, modified: '' }) }
      if (!art.ready) return
    }
    v.key = key
    const k = v.firstChild, f = Math.min(1, 6000 / w), x = k.getContext('2d')
    k.width = Math.max(1, w * f); k.height = high
    x.scale(f, 1)
    if (track === 'sounds') {
      x.fillStyle = getComputedStyle(v).color
      for (let i = 0; i < w; i += 2) { const a = Math.floor((c.start + i / zoom * c.speed) * 50), b = Math.max(a + 1, Math.floor((c.start + (i + 2) / zoom * c.speed) * 50)); let top = 0; for (let j = a; j < b; j++) top = Math.max(top, art.data[j] || 0); const s = Math.max(1, Math.sqrt(top / 255) * (high - 16)); x.fillRect(i, high - 2 - s, 1.4, s) }
    } else {
      const wide = c.video ? high * 16 / 9 : high * art.img.naturalWidth / art.img.naturalHeight
      for (let i = 0; i < w; i += wide) {
        if (!c.video) { x.drawImage(art.img, i, 0, wide, high); continue }
        const m = clamp(Math.floor((c.start + (i + wide / 2) / zoom * c.speed) / c.seconds * n), 0, n - 1)
        x.drawImage(art.img, m * 96, 0, 96, 54, i, 0, wide, high)
      }
    }
  }
  /** Points that a moved edge sticks to. */
  const edges = not => { const o = [0, now]; place.main.forEach(m => o.push(m.at, m.end)); ['over', 'texts', 'sounds'].forEach(k => p[k].forEach(c => c.id !== not && o.push(c.at, c.at + longOf(c)))); return o }
  const stick = (v, list) => { const near = list.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a, Infinity); return Math.abs(near - v) * zoom < 8 ? near : v }
  function grab(e, id, track) {
    if (e.button) return
    e.stopPropagation(); e.preventDefault()
    timeline.focus({ preventScroll: true })
    if (chosen !== id) choose(id)
    const c = find(p, id).clip, from = copy(c), x0 = e.clientX, scroll = timeline.scrollLeft, side = e.target.className === 'from' ? 'start' : e.target.className === 'to' ? 'end' : null, list = edges(id), at0 = startOf(p, id)
    let moved = false, to = -1
    const move = v => {
      const by = (v.clientX - x0 + timeline.scrollLeft - scroll) / zoom
      if (!moved && Math.abs(by * zoom) < 4) return
      moved = true
      const view = tiles.get(id)
      if (side) {
        const edge = at0 + (side === 'end' ? longOf(from) : 0)
        trim(p, id, from, side, (track === 'main' && side === 'start' ? edge + by : stick(edge + by, list)) - edge)
        // What is seen while trimming is the edge itself.
        place = lay(p)
        if (track === 'main') { const s = startOf(p, id); now = side === 'end' ? s + longOf(c) - .02 : s } else now = side === 'end' ? c.at + longOf(c) - .02 : c.at
        refresh()
      } else if (track === 'main') {
        view.classList.add('lifted')
        view.style.transform = `translateX(${v.clientX - x0 + timeline.scrollLeft - scroll}px)`
        const middle = at0 + longOf(c) / 2 + by, others = place.main.filter(m => m.clip.id !== id)
        to = others.findIndex(m => middle < (m.at + m.end) / 2)
        if (to < 0) to = others.length
        others.forEach((m, i) => { tiles.get(m.clip.id).style.transform = i >= to && m.at < at0 ? `translateX(${longOf(c) * zoom}px)` : i < to && m.at > at0 ? `translateX(${-longOf(c) * zoom}px)` : '' })
      } else {
        const long = longOf(c), a = stick(from.at + by, list), b = stick(from.at + by + long, list) - long
        c.at = Math.max(0, a !== from.at + by ? a : b)
        refresh()
      }
      const b = timeline.getBoundingClientRect()
      if (v.clientX > b.right - 24) timeline.scrollLeft += 14
      if (v.clientX < b.left + 24) timeline.scrollLeft -= 14
    }
    pull(e, move, () => {
      tiles.forEach(v => { v.style.transform = ''; v.classList.remove('lifted') })
      if (!moved) return
      if (to >= 0) { const n = p.main.findIndex(k => k.id === id); p.main.splice(to, 0, p.main.splice(n, 1)[0]) }
      kept(); show(tool)
    })
  }

  // ---- Doing something with a clip ----
  function split() {
    const f = picked() && visible(picked()) || picked()?.track === 'sounds' ? picked() : null, id = f?.clip.id || place.main.find(m => now > m.at && now < m.end)?.clip.id
    const b = id && cut(p, id, now - startOf(p, id))
    if (b) { kept(); choose(b.id, false) }
  }
  function twin() { const f = picked(); if (!f) return; const c = copy(f.clip); c.id = newId(); if (c.at !== undefined) c.at += longOf(c); p[f.track].splice(f.n + 1, 0, c); kept(); choose(c.id, false) }
  function remove() { const f = picked(); if (!f) return; p[f.track].splice(f.n, 1); chosen = null; kept(); film.tidy(p); show(tool) }
  /** Holds the picture of this moment for a while. */
  function freeze() {
    const f = picked()
    if (!f || !f.clip.video || !visible(f)) return
    const l = local(f.clip), t0 = f.clip.start + l * f.clip.speed, b = cut(p, f.clip.id, l), still = { ...copy(f.clip), id: newId(), video: false, still: Math.round(t0 * 1000) / 1000, start: 0, length: 2, speed: 1, seconds: 0, sound: false }
    delete still.keys; delete still.change
    if (still.at !== undefined) { still.at = now; if (b) b.at += 2 }
    p[f.track].splice(f.n + 1, 0, still)
    kept(); choose(still.id, false)
  }
  function detach() {
    const f = picked(), c = f.clip
    p.sounds.push({ id: newId(), path: c.path, at: startOf(p, c.id), start: c.start, length: c.length, seconds: c.seconds, speed: c.speed, volume: c.volume || 100, fadeIn: c.fadeIn || 0, fadeOut: c.fadeOut || 0 })
    c.volume = 0
    chosen = p.sounds.at(-1).id
    kept(); show('clip')
  }
  /** Between the main track and the one on top of it. */
  function swapTrack() {
    const f = picked(), c = f.clip
    if (f.track === 'main') { const at = startOf(p, c.id); p.main.splice(f.n, 1); delete c.change; Object.assign(c, { at, scale: 45, x: .24, y: -.22, fit: 'contain' }); p.over.push(c) }
    else { const n = place.main.findIndex(m => c.at < (m.at + m.end) / 2); p.over.splice(f.n, 1); delete c.at; Object.assign(c, { scale: 100, x: 0, y: 0 }); p.main.splice(n < 0 ? p.main.length : n, 0, c) }
    kept(); choose(c.id)
  }
  const clipMenu = () => {
    const f = picked(), c = f.clip, seen = f.track === 'main' || f.track === 'over'
    return [{ ic: 'scissors', text: t('splitClip'), key: 'S', run: split }, { ic: 'copy', text: t('duplicate'), key: 'Ctrl+D', run: twin }, ...seen ? [
      { ic: 'snowflake', text: t('freeze'), off: !c.video, run: freeze }, { ic: 'audio-lines', text: t('detach'), off: !c.sound, run: detach }, { ic: 'layers', text: f.track === 'main' ? t('toTop') : t('toMain'), run: swapTrack },
      { sep: true }, { ic: 'clipboard-list', text: t('copyEdits'), run: () => { openFilm.edits = copy({ adj: c.adj, look: c.look, vignette: c.vignette, grain: c.grain }) } }, { ic: 'clipboard-paste', text: t('pasteEdits'), off: !openFilm.edits, run: () => { Object.assign(c, copy(openFilm.edits)); kept() } }] : [],
      { sep: true }, { ic: 'trash-2', text: t('delete'), key: 'Delete', danger: true, run: remove }]
  }
  const snapshot = safely(async () => {
    const c = document.createElement('canvas')
    c.width = p.w; c.height = p.h
    const target = film.paint(p, Math.min(now, place.total - .001), p.w, p.h, k => sources.texture(k), false), d = new Uint8ClampedArray(p.w * p.h * 4)
    film.painter.read(target, p.w, p.h, new Uint8Array(d.buffer))
    c.getContext('2d').putImageData(new ImageData(d, p.w, p.h), 0, 0)
    const r = await writeCanvas(c, join(state.start.pictures, `${name()} ${clock(now, true).replace(/[:.]/g, '-')}.jpg`))
    draw(); api('scan')
    toast(t('saved', nameOf(r.path)), t('reveal'), () => api('reveal', { path: r.path }))
  })

  // ---- Panels ----
  const headline = (text, ...m) => h('h2', text, h('span.row', m))
  const live = (o, k) => ({ input: v => { o[k] = v; draw() }, change: () => { kept() } })
  const clipOnly = (work, need = c => c.w) => { const f = picked(); return f && f.track !== 'texts' && need(f.clip) ? work(f.clip, f) : [h('p.hint', t('chooseClip'))] }
  const addFromLibrary = safely(async onTop => { const i = await pick(); if (i?.length) await add(i, onTop) })
  const askSounds = safely(async () => { const s = await api('choose', { kind: 'files', title: t('addSound'), filters: [{ name: t('sound'), ends: [...soundEnds, 'mp4', 'mov', 'mkv', 'webm'] }] }); if (s.length) addSounds(s) })
  const again = () => show(tool)
  const panels = {
    media: () => [headline(t('media')), button('image-plus', t('addMedia'), () => addFromLibrary(), { cls: 'main' }), button('layers', t('addOnTop'), () => addFromLibrary(true)), button('music', t('addSound'), askSounds), button('captions', t('addSubtitles'), safely(async () => { const [f] = await api('choose', { kind: 'files', title: t('addSubtitles'), filters: [{ name: 'SRT, VTT', ends: ['srt', 'vtt'] }] }); if (f) addSubtitles(f) })), h('p.hint', t('mediaHint'))],
    text() {
      const f = picked(), l = f?.track === 'texts' && f.clip.layer.kind === 'text' ? f.clip : null
      const styles = h('div.grid', textStyles.map(s => h('button', { style: 'padding:0;overflow:hidden', 'aria-label': t('style'), onclick: () => { if (!l) { const n = textLayer(); applyStyle(n, s); return fontsReady([n]).then(() => addLayer(n)) } applyStyle(l.layer, s); wordsReady(p).then(() => { kept(); again() }) } }, styleSample(s))))
      const middle = w => { if (w.x) l.layer.x = .5; if (w.y) l.layer.y = .5; draw() }
      return [headline(t('text'), l && button('plus', t('addText'), () => addLayer(textLayer()), { only: true })), !l && button('plus', t('addText'), () => addLayer(textLayer()), { cls: 'main' }), l && [textSettings(l.layer, () => { draw(); drawTimeline() }, kept, again), h('h3', t('middle')), placing(l, middle), timing(l)], h('h3', t('style')), styles]
    },
    stickers() {
      const f = picked(), l = f?.track === 'texts' && f.clip.layer.kind !== 'text' ? f.clip : null
      return [headline(t('stickers')), l && [l.layer.kind === 'shape' && [h('h3', t('line')), slider(t('thickness'), l.layer.line, { min: 0, max: .08, step: .002, usual: .01, show: v => Math.round(v * 500), ...live(l.layer, 'line') }), colourPick(l.layer.color, v => { l.layer.color = v; kept() }), h('h3', t('fill')), colourPick(l.layer.fill, v => { l.layer.fill = v; kept() }, true)], l.layer.kind === 'sticker' && slider(t('size'), l.layer.size, { min: .02, max: 1.2, step: .005, usual: .2, show: v => Math.round(v * 1000), ...live(l.layer, 'size') }),
        l.layer.kind !== 'sticker' && l.layer.w !== undefined && slider(t('size'), 100, { min: 10, max: 400, usual: 100, show: v => v + '%', input: v => { const k = v / 100 / (l.grown || 1); l.layer.w *= k; l.layer.h *= k; l.grown = v / 100; draw() }, change: () => { delete l.grown; kept(); again() } }),
        slider(t('opacity'), l.layer.alpha ?? 100, { min: 5, max: 100, usual: 100, ...live(l.layer, 'alpha') }), h('h3', t('middle')), placing(l, w => { if (w.x) l.layer.x = .5; if (w.y) l.layer.y = .5; draw() }), timing(l)],
        h('h3', t('shapes')), h('div.grid', shapes.map(s => { const c = h('canvas', { width: 80, height: 60, style: 'width:56px' }); drawLayer(c.getContext('2d'), { kind: 'shape', shape: s, x: .5, y: .5, w: .9, h: s === 'line' ? .1 : .7, line: .06, color: getComputedStyle(el).color }, (a, b) => [a * 80, b * 60], 60); return h('button', { title: t('shape_' + s), 'aria-label': t('shape_' + s), onclick: () => addLayer({ kind: 'shape', shape: s, w: .4, h: s === 'line' ? .04 : s === 'arrow' ? .18 : .3, line: .012, color: '#ff3e4d', fill: null }) }, c) })),
        h('h3', t('emoji')), h('div.grid', stickerList.map(s => h('button', { onclick: () => addLayer({ kind: 'sticker', text: s, size: .2 }, 'pop') }, s)))]
    },
    clip() {
      const f = picked()
      if (f?.track === 'texts') return [headline(t('clip')), timing(f.clip)]
      return clipOnly((c, { track }) => {
        const heard = track === 'sounds' || c.video && c.sound, l = () => clamp(local(c), 0, longOf(c)), a = placeAt(c, l()), put = k => ({ input: v => { moveClip(c, l(), { [k]: v }); draw() }, change: kept })
        return [headline(t('clip')), h('small', nameOf(c.path)),
          track === 'sounds' || c.video ? h('div', h('h3', t('speed')), h('div.chips', [.25, .5, 1, 1.5, 2, 4].map(v => h('button.chip', { 'aria-pressed': String(c.speed === v), onclick: () => { c.speed = v; kept(); again() } }, v + '×'))), slider(t('speed'), Math.log2(c.speed), { min: -3.3, max: 4, step: .01, show: v => (2 ** v).toFixed(2) + '×', input: v => { c.speed = Math.round(2 ** v * 100) / 100; refresh() }, change: () => { kept(); again() } })) : slider(t('duration'), c.length, { min: .2, max: 20, step: .1, usual: 4, show: v => t('seconds', v.toFixed(1)), input: v => { c.length = v; refresh() }, change: kept }),
          heard && [h('h3', t('sound')), slider(t('volume'), c.volume, { min: 0, max: 200, usual: 100, show: v => v + '%', ...live(c, 'volume') }), slider(t('fadeIn'), c.fadeIn || 0, { min: 0, max: 5, step: .1, show: v => t('seconds', v), ...live(c, 'fadeIn') }), slider(t('fadeOut'), c.fadeOut || 0, { min: 0, max: 5, step: .1, show: v => t('seconds', v), ...live(c, 'fadeOut') })],
          track !== 'sounds' && [h('h3', t('picture')), choice([['contain', t('fitWhole')], ['cover', t('fitFill')], ['blur', t('fitBlur')]], c.fit, v => { c.fit = v; kept() }), slider(t('size'), a.scale, { min: 5, max: 400, usual: 100, show: v => Math.round(v) + '%', ...put('scale') }), slider(t('angle'), a.turn, { min: -180, max: 180, show: v => Math.round(v) + '°', ...put('turn') }), slider(t('opacity'), a.alpha, { min: 0, max: 100, usual: 100, ...put('alpha') }),
            h('div.grid.two', button('flip-vertical-2', t('mirrorX'), () => { c.flipX = !c.flipX; kept() }), button('flip-horizontal-2', t('mirrorY'), () => { c.flipY = !c.flipY; kept() })), cropping(c),
            h('h3', t('middle')), placing(c, w => { moveClip(c, l(), { ...w.x && { x: 0 }, ...w.y && { y: 0 } }); draw() }),
            track === 'over' && field(t('blend'), select(['normal', 'multiply', 'screen', 'add'].map(b => [b, t('blend_' + b)]), c.blend || 'normal', v => { c.blend = v; kept() }))],
          h('div.grid.two', clipMenu().filter(m => m.run && !m.off && !['trash-2', 'copy', 'scissors', 'clipboard-list', 'clipboard-paste'].includes(m.ic)).map(m => button(m.ic, m.text, m.run)))]
      }, () => true)
    },
    adjust: () => clipOnly(c => { const a = c.adj ||= { ...FLAT }; return [headline(t('adjust'), button('rotate-ccw', t('reset'), () => { delete c.adj; delete c.vignette; delete c.grain; kept(); again() }, { only: true })), adjusters(['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'vibrance', 'saturation', 'clarity', 'dehaze', 'sharpen', 'fade'], a, draw, kept), slider(t('vignette'), c.vignette || 0, live(c, 'vignette')), slider(t('grain'), c.grain || 0, { min: 0, ...live(c, 'grain') }), button('copy-check', t('toAllClips'), () => { p.main.forEach(o => { Object.assign(o, copy({ adj: c.adj, vignette: c.vignette || 0, grain: c.grain || 0 })) }); kept(); toast(t('done')) })] }),
    looks: () => clipOnly(c => {
      const cubes = state.start.presets?.cubes || [], one = (id, text) => { const k = h('canvas', { width: 90, height: 90 }); k.look = id; return h('button', { 'aria-pressed': String((c.look?.id || 'none') === id), onclick: e => { c.look = id === 'none' ? undefined : { id, amount: c.look?.amount || 100 }; panel.querySelectorAll('.looks button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); kept() } }, k, text) }
      setTimeout(() => drawLooks(c), 30)
      return [headline(t('looks')), slider(t('strength'), c.look?.amount ?? 100, { min: 0, max: 100, usual: 100, input: v => { if (c.look) c.look.amount = v; draw() }, change: kept }), h('div.looks', looks.map(id => one(id, t('look_' + id))), cubes.map(k => one('cube:' + k.id, k.name))), button('copy-check', t('toAllClips'), () => { p.main.forEach(o => { o.look = c.look && copy(c.look) }); kept(); toast(t('done')) })]
    }),
    motion: () => clipOnly((c, { track }) => {
      const l = clamp(local(c), 0, longOf(c)), near = c.keys?.find(k => Math.abs(k.t - l) < .06), kinds = [['none', 'ban'], ['in', 'zoom-in'], ['out', 'zoom-out'], ['left', 'arrow-left'], ['right', 'arrow-right'], ['up', 'arrow-up']]
      return track === 'sounds' ? [h('p.hint', t('chooseClip'))] : [headline(t('motion')), h('div.grid.two', kinds.map(([k, ic]) => button(ic, t('move_' + k), () => { movement(c, k); kept(); again() }))),
        h('h2', t('appear')), h('p.hint', t('appearHint')), comings(c, clipMotions, 'appear', 'appearOut', longOf(c), () => startOf(p, c.id)),
        button('copy-check', t('toAllClips'), () => { p[track].forEach(o => { for (const k of ['appear', 'appearOut', 'inLong', 'outLong']) if (c[k] !== undefined) o[k] = c[k]; else delete o[k] }); kept(); toast(t('done')) }),
        h('h3', t('keyPoints')), h('p.hint', t('keyHint')),
        button(near ? 'diamond-minus' : 'diamond-plus', near ? t('removeKey') : t('addKey'), () => { if (near) { c.keys.splice(c.keys.indexOf(near), 1); if (!c.keys.length) delete c.keys } else { (c.keys ||= []).push({ ...placeAt(c, l), t: l }); c.keys.sort((a, b) => a.t - b.t) } kept(); again() }),
        c.keys?.length > 0 && h('div.chips', c.keys.map(k => h('button.chip', { 'aria-pressed': String(k === near), onclick: () => { seek(startOf(p, c.id) + k.t); setTimeout(again) } }, clock(k.t, true)))), c.keys?.length > 0 && toggle(t('evenPace'), c.even, v => { c.even = v; kept() })]
    }),
    change: () => clipOnly((c, { track, n }) => {
      if (track !== 'main' || !n) return [headline(t('transition')), h('p.hint', t('changeHint'))]
      const set = kind => { c.change = kind ? { kind, long: c.change?.long || .8 } : undefined; if (!kind) delete c.change; kept(); again() }
      return [headline(t('transition')), h('div.grid.changes', [null, ...changes].map(k => h('button', { 'aria-pressed': String((c.change?.kind || null) === k), onclick: () => { set(k); if (k) preview(c) } }, icon(changeIcons[k], 20), k ? t('change_' + k) : t('none')))),
        c.change && slider(t('duration'), c.change.long, { min: .1, max: 4, step: .1, usual: .8, show: v => t('seconds', v.toFixed(1)), input: v => { c.change.long = v; refresh() }, change: kept }), button('copy-check', t('toAllClips'), () => { p.main.forEach((o, i) => { if (i) c.change ? o.change = copy(c.change) : delete o.change }); kept(); toast(t('done')) })]
    }),
    layers() {
      const name = (c, track) => track === 'texts' ? (c.layer.text || t(c.layer.kind === 'shape' ? 'shape_' + c.layer.shape : 'picture')).split('\n')[0] : nameOf(c.path)
      const kind = (c, track) => track === 'texts' ? ({ text: 'type', sticker: 'smile', shape: 'shapes', picture: 'image' }[c.layer.kind] || 'type') : track === 'sounds' ? 'music' : c.video ? 'video' : 'image'
      const flip = (c, k) => { if (c[k]) delete c[k]; else c[k] = true; kept(); again() }
      const row = (c, track, list) => {
        const n = list.indexOf(c), order = track === 'texts' || track === 'over'
        return h('div.layer' + (c.id === chosen ? '.on' : '') + (c.hidden ? '.off' : ''),
          h('button.pick', { onclick: () => { const at = startOf(p, c.id); if (now < at || now >= at + longOf(c)) seek(at + Math.min(.5, longOf(c) / 2)); choose(c.id) } }, icon(kind(c, track), 16), h('span', name(c, track)), h('small', clock(startOf(p, c.id)))),
          order && act('chevron-up', t('forward'), () => { list.splice(n, 1); list.splice(n + 1, 0, c); kept(); again() }), order && act('chevron-down', t('backward'), () => { list.splice(n, 1); list.splice(Math.max(0, n - 1), 0, c); kept(); again() }),
          track !== 'sounds' && h('button.only', { title: t(c.hidden ? 'show' : 'hide'), 'aria-label': t(c.hidden ? 'show' : 'hide'), 'aria-pressed': String(!!c.hidden), onclick: () => flip(c, 'hidden') }, icon(c.hidden ? 'eye-off' : 'eye', 16)),
          track !== 'sounds' && h('button.only', { title: t(c.locked ? 'unlockLayer' : 'lockLayer'), 'aria-label': t(c.locked ? 'unlockLayer' : 'lockLayer'), 'aria-pressed': String(!!c.locked), onclick: () => flip(c, 'locked') }, icon(c.locked ? 'lock' : 'lock-open', 16)))
      }
      // What is drawn last lies on top, so it comes first.
      const group = (title, track, list) => list.length > 0 && [h('h3', title), h('div.layers', [...list].reverse().map(c => row(c, track, list)))]
      return [headline(t('layers')), h('p.hint', t('layersHint')), group(t('layerTexts'), 'texts', p.texts), group(t('layerOver'), 'over', p.over), group(t('layerMain'), 'main', [...p.main].reverse()), group(t('layerSounds'), 'sounds', p.sounds), !p.main.length && !p.texts.length && h('p.hint', t('startHint'))]
    },
    key: () => clipOnly(c => [headline(t('greenScreen')), toggle(t('greenScreen'), !!c.key, v => { c.key = v ? { color: '#00d300', amount: 40 } : undefined; if (!v) delete c.key; kept(); again() }), h('p.hint', t('greenHint')), c.key && [slider(t('tolerance'), c.key.amount, { min: 1, max: 100, usual: 40, ...live(c.key, 'amount') }), h('h3', t('colour')), h('div.chips', [['#00d300', t('green')], ['#0047ff', t('blue')]].map(([v, text]) => h('button.chip', { 'aria-pressed': String(c.key.color === v), onclick: () => { c.key.color = v; kept(); again() } }, text)), h('input', { type: 'color', value: c.key.color, title: t('ownColour'), oninput: e => { c.key.color = e.target.value; draw() }, onchange: kept }))]]),
    format: () => [headline(t('videoFormat')), h('h3', t('ratio')), h('div.chips', sizes.map(([text, w, g]) => h('button.chip', { 'aria-pressed': String(Math.abs(w / g - p.w / p.h) < .01), onclick: () => { p.w = w; p.h = g; kept(); again() } }, text))), h('h3', t('frameRate')), h('div.chips', [24, 25, 30, 50, 60].map(f => h('button.chip', { 'aria-pressed': String(p.fps === f), onclick: () => { p.fps = f; kept(); again() } }, String(f)))), h('h3', t('background')), colourPick(p.ground, v => { p.ground = v; kept() })],
  }
  const cropping = c => { const b = c.box ||= [0, 0, 0, 0], one = (k, text) => slider(text, Math.round(b[k] * 100), { min: 0, max: 90, show: v => v + '%', input: v => { b[k] = v / 100; draw() }, change: kept }); return h('details', h('summary', icon('crop', 18), t('crop')), h('div', one(0, t('left')), one(2, t('right')), one(1, t('top')), one(3, t('bottom')))) }
  /** How a thing comes in and goes out: a kind and seconds for each. `at()` is when it starts in the film. */
  function comings(o, kinds, inKey, outKey, long, at) {
    const auto = motionTime(long), same = o[inKey] === 'type' ? 'none' : o[inKey] || 'none', goes = o[outKey] ?? same
    const tryIt = coming => { now = coming ? at() : Math.max(at(), at() + long - (o.outLong ?? auto) - .3); play(true); setTimeout(() => playing && play(false), ((coming ? o.inLong : o.outLong) ?? auto) * 1000 + 700) }
    // Going out as it came in needs no setting of its own, so it follows when the way in changes.
    const chips = (key, value, coming) => h('div.chips', kinds.map(m => h('button.chip', { 'aria-pressed': String(value === m), onclick: () => { o[key] = m; if (!coming && m === same) delete o[key]; kept(); again(); if (m !== 'none') tryIt(coming) } }, t('text_' + m))))
    const time = (key, coming) => slider(t('duration'), o[key] ?? auto, { min: 0, max: Math.min(5, long), step: .05, usual: auto, show: v => t('seconds', v.toFixed(2)), input: v => { o[key] = v; draw() }, change: () => { kept(); tryIt(coming) } })
    return [h('h3', t('comingIn')), chips(inKey, o[inKey] || 'none', true), time('inLong', true), h('h3', t('goingOut')), chips(outKey, goes, false), time('outLong', false)]
  }
  const timing = l => [comings(l, textMotions.filter(m => m !== 'type' || l.layer.kind === 'text'), 'motion', 'motionOut', l.long, () => l.at), h('h3', t('duration')), slider(t('duration'), l.long, { min: .2, max: 30, step: .1, usual: 3, show: v => t('seconds', v.toFixed(1)), input: v => { l.long = v; refresh() }, change: () => { kept(); again() } })]
  /** Places words or a clip in the middle, and keeps their height while they are dragged. */
  const placing = (o, set) => [h('div.grid.two', button('align-center-vertical', t('centreAcross'), () => { set({ x: true }); kept() }), button('align-center-horizontal', t('centreUpDown'), () => { set({ y: true }); kept() })), toggle(t('lockUpDown'), !!o.lockY, v => { if (v) o.lockY = true; else delete o.lockY; kept() }), h('p.hint', t('dragHint'))]
  function preview(c) { const m = lay(p).main.find(m => m.clip === c); now = Math.max(0, m.at - .3); play(true); setTimeout(() => playing && play(false), (m.over + .7) * 1000) }
  function drawLooks(c) {
    const s = sources.texture(c), g = film.painter
    if (!s || tool !== 'looks') return
    const cw = s.w > s.h ? Math.round(90 * s.w / s.h) : 90, ch = s.w > s.h ? 90 : Math.round(90 * s.h / s.w), base = g.target('tiny', cw, ch), d = new Uint8ClampedArray(cw * ch * 4)
    g.place(s.texture, [s.w, s.h], [1, 0, 0, 0, 1, 0, 0, 0, 1], cw, ch, {}, base)
    for (const k of panel.querySelectorAll('.looks canvas')) {
      const done = g.grade(base.texture, cw, ch, { look: { id: k.look, amount: 100 } }, 'tinier') || base
      g.read(done, cw, ch, new Uint8Array(d.buffer))
      k.getContext('2d').putImageData(new ImageData(d, cw, ch), -(cw - 90) / 2, -(ch - 90) / 2)
    }
    draw()
  }
  const toolList = [['media', 'image-plus', 'media'], ['layers', 'layers', 'layers'], ['text', 'type', 'text'], ['stickers', 'smile', 'stickers'], null, ['clip', 'square-pen', 'clip'], ['adjust', 'sliders-horizontal', 'adjust'], ['looks', 'swatch-book', 'looks'], ['motion', 'move', 'motion'], ['change', 'blend', 'transition'], ['key', 'person-standing', 'greenScreen'], null, ['format', 'proportions', 'videoFormat']]
  function show(name) {
    const at = panel.scrollTop, same = name === tool
    tool = name
    rail.replaceChildren(...toolList.map(x => x ? h('button', { 'aria-pressed': String(x[0] === name), onclick: () => show(x[0]) }, icon(x[1], 22), t(x[2])) : h('hr')))
    panel.replaceChildren(...panels[name]().flat(4).filter(Boolean))
    panel.scrollTop = same ? at : 0
  }

  // ---- Files ----
  const more = () => [{ ic: 'file-plus-2', text: t('newVideo'), run: async () => { if (await leave() !== false) { drop(page); openFilm.fresh = true; openFilm() } } }, { ic: 'folder-open', text: t('openProject'), key: 'Ctrl+O', run: openProject }, { ic: 'save-all', text: t('saveProjectAs'), run: () => saveProject(true) }]
  async function saveProject(as) {
    try {
      let to = path
      if (!to || as) { to = await api('choose', { kind: 'save', title: t('saveProject'), folder: state.start.pictures, name: name() + '.ingunfilm', filters: [{ name: 'IngUn Photos', ends: ['ingunfilm'] }] }); if (!to) return false; if (endOf(to) !== 'ingunfilm') to += '.ingunfilm' }
      await api('project-save', { path: to, project: p })
      path = to; dirty = false
      clearTimeout(keeping); api('autosave', null)
      draw(); toast(t('saved', nameOf(to)))
      return true
    } catch (e) { failed(e); return false }
  }
  const openProject = safely(async () => {
    if (await leave() === false) return
    const [f] = await api('choose', { kind: 'files', title: t('openProject'), filters: [{ name: 'IngUn Photos', ends: ['ingunfilm'] }] })
    if (f) load(await api('project-open', { path: f }), f)
  })
  function load(project, from) {
    if (project?.v !== 1 || !Array.isArray(project.main)) return toast(t('notAProject'))
    p = { ...emptyFilm(), ...project }
    path = from; chosen = null; now = 0; dirty = false
    past.list = []; past.at = -1; past.keep()
    wordsReady(p).then(draw)
    refresh(); fitTime(); show('media')
  }
  async function leave() {
    play(false)
    if (!dirty || !place.total) return true
    const a = await dialog(close => [h('h2', t('unsavedVideo')), h('p', t('unsavedVideoText')), h('div.row.end.wrap', h('button', { onclick: () => close('no') }, t('dontSave')), h('button', { onclick: () => close() }, t('cancel')), h('button.main', { onclick: () => close('yes') }, t('save')))])
    if (a === 'no') { clearTimeout(keeping); api('autosave', null); return true }
    return a === 'yes' ? saveProject() : false
  }
  async function exportFilm() {
    if (!place.total || busy) return toast(t('chooseClip'))
    play(false)
    const s = state.settings, short = Math.min(p.w, p.h)
    let end = s.filmEnd || 'mp4', side = Math.min(s.filmSide || 1080, 2160), fps = p.fps, crf = s.filmQuality || 21, folder = s.filmFolder || (path ? folderOf(path) : state.start.videos || state.start.pictures)
    const plan = await dialog(close => {
      const file = h('input', { value: name(), maxLength: 180, autofocus: true }), where = h('small', folder), text = h('p.hint')
      const kinds = [['mp4', 'MP4'], ['mov', 'MOV'], ['mkv', 'MKV'], ['gif', 'GIF'], ['m4a', t('onlySound') + ' M4A'], ['wav', t('onlySound') + ' WAV'], ['flac', t('onlySound') + ' FLAC']]
      const pictures = h('div', { style: 'display:contents' }), size = () => { const f = side / short; return [p.w * f, p.h * f].map(v => Math.max(2, Math.round(v / 2) * 2)) }
      const fill = () => {
        const heard = ['m4a', 'wav', 'flac'].includes(end), gif = end === 'gif'
        if (gif) { side = Math.min(side, 480); fps = Math.min(fps, 15) } else { if (side < 480) side = 1080; if (fps < 24) fps = p.fps }
        pictures.replaceChildren(...heard ? [] : [field(t('resolution'), select((gif ? [240, 360, 480] : [480, 720, 1080, 1440, 2160]).map(v => [v, v === 2160 ? '4K (2160p)' : v + 'p']), side, v => { side = +v; fill() })), field(t('frameRate'), select((gif ? [8, 10, 12, 15] : [24, 25, 30, 50, 60]).map(v => [v, v + ' fps']), fps, v => { fps = +v })), !gif && field(t('quality'), select([[27, t('qualitySmall')], [21, t('qualityGood')], [16, t('qualityBest')]], crf, v => { crf = +v }))].filter(Boolean))
        text.textContent = heard ? clock(place.total) : `${size().join(' × ')} · ${clock(place.total)}`
      }
      fill()
      return [h('h2', t('export')), field(t('name'), file), field(t('format'), select(kinds, end, v => { end = v; fill() })), pictures, h('div.field', h('span', t('folder'), h('br'), where), button('folder-open', t('change'), async () => { const f = await api('choose', { kind: 'folder', folder }); if (f) { folder = f; where.textContent = f } })), text,
        h('div.row.end', h('button', { onclick: () => close() }, t('cancel')), button('share', t('export'), () => { if (file.value.trim()) close({ path: join(folder, file.value.trim().replace(/[\\/:*?"<>|]/g, '-') + '.' + end), w: size()[0], h: size()[1], fps, crf }) }, { cls: 'main' }))]
    })
    if (!plan) return
    saveSettings({ filmEnd: end, filmSide: end === 'gif' ? s.filmSide : side, filmQuality: crf, filmFolder: folder })
    busy = true
    // The preview gives its memory to the export.
    sources.end()
    const stop = {}, begun = performance.now()
    let shut
    dialog(close => { shut = close; const bar = h('progress', { max: 1, value: 0 }), text = h('small', t('exporting')); stop.tell = d => { bar.value = d; const left = (performance.now() - begun) / d * (1 - d) / 1000; text.textContent = `${Math.round(d * 100)}% · ${t('timeLeft', clock(left + 1))}` }; return [h('h2', t('exporting')), h('p', nameOf(plan.path)), bar, text, h('div.row.end', h('button', { onclick: () => { stop.now = true } }, t('stop')))] }, { lock: true, cls: 'busy' })
    try {
      const done = ['m4a', 'wav', 'flac'].includes(end) ? await api('sound', { path: plan.path, seconds: place.total, sounds: soundsOf(p) }) : await writeFilm(p, plan, d => stop.tell(d), stop)
      shut()
      api('scan')
      toast(t('exported', nameOf(done.path)), t('reveal'), () => api('reveal', { path: done.path }), 15000)
      openFilm.done = done
    } catch (e) { shut(); if (e.message !== 'stopped') failed(e) } finally { busy = false; draw() }
  }
  function keys(k) {
    const f = picked()
    switch (k) {
      case 'Space': play(!playing); return true
      case 'Ctrl+Z': past.go(-1); return true
      case 'Ctrl+Y': case 'Ctrl+Shift+Z': past.go(1); return true
      case 'Ctrl+S': saveProject(); return true
      case 'Ctrl+Shift+S': saveProject(true); return true
      case 'Ctrl+E': exportFilm(); return true
      case 'Ctrl+O': openProject(); return true
      case 'S': case 'Ctrl+B': split(); return true
      case 'Ctrl+D': twin(); return true
      case 'Ctrl+C': if (f) openFilm.clip = { track: f.track, clip: copy(f.clip) }; return true
      case 'Ctrl+V': if (openFilm.clip) { const { track, clip } = copy(openFilm.clip); clip.id = newId(); if (clip.at !== undefined) clip.at = now; p[track].splice(track === 'main' ? place.main.filter(m => m.at < now).length : p[track].length, 0, clip); kept(); choose(clip.id) } return true
      case 'Delete': case 'Backspace': remove(); return true
      case 'ArrowLeft': case ',': seek(now - 1 / p.fps); return true
      case 'ArrowRight': case '.': seek(now + 1 / p.fps); return true
      case 'Shift+ArrowLeft': seek(now - 1); return true
      case 'Shift+ArrowRight': seek(now + 1); return true
      case 'ArrowUp': seek(Math.max(0, ...place.main.map(m => m.at).filter(a => a < now - .01))); return true
      case 'ArrowDown': seek(Math.min(place.total, ...place.main.map(m => m.end).filter(a => a > now + .01))); return true
      case 'Home': seek(0); return true
      case 'End': seek(place.total); return true
      case 'Ctrl++': case 'Ctrl+=': setZoom(zoom * 1.4); return true
      case 'Ctrl+-': setZoom(zoom / 1.4); return true
      case 'Ctrl+0': fitTime(); return true
      case 'Escape': if (chosen) { choose(null); return true } leave().then(ok => ok !== false && drop(page)); return true
    }
  }

  show('media')
  refresh()
  // For the tests of the app.
  openFilm.now = { get film() { return p }, get at() { return now }, get chosen() { return chosen }, seek, choose, add, addPaths, load, kept, canvas, write: (plan, tell = () => { }) => writeFilm(p, plan, tell, {}) }
  if (path) { try { load(await api('project-open', { path }), path) } catch (e) { path = null; failed(e) } }
  else if (items.length) { await add(items); now = 0; fitTime() }
  else if (!openFilm.fresh) {
    const old = await api('autosaved').catch(() => null)
    if (old?.project?.main?.length && await dialog(close => [h('h2', t('goOn')), h('p', t('goOnText')), h('div.row.end', h('button', { onclick: () => close(false) }, t('newVideo')), h('button.main', { onclick: () => close(true) }, t('goOnYes')))])) { load(old.project, old.path); dirty = true }
  }
  openFilm.fresh = false
  return page
}
