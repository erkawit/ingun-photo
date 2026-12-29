// One picture or video, large, with its neighbours below.
import { api, button, bytes, clamp, clock, drag, endOf, folderOf, h, icon, lang, menu, nameOf, on, slider, state, t, toast, url, saveSettings } from './core.js'
import { drop, fullscreen, openFilm, openPhoto, push } from './app.js'
import { actions, day, print, remove } from './library.js'
import { lib, note } from './items.js'

/** Gives a video the address of a lighter copy when the engine cannot play it itself. */
export async function playable(video, path, tell) {
  // Another address, but still a picture that can be read.
  video.crossOrigin = 'anonymous'
  const wide = () => new Promise(done => { video.onloadeddata = () => done(video.videoWidth > 0); video.onerror = () => done(false); setTimeout(() => done(video.readyState > 1 && video.videoWidth > 0), 8000) })
  if (!playable.known.has(path)) {
    video.src = url.media(path)
    if (await wide()) return
  }
  const off = on('proxy', p => p.path === path && tell?.(p.done))
  tell?.(0)
  try {
    playable.known.set(path, playable.known.get(path) || await api('proxy', { path }))
    video.src = url.media(playable.known.get(path))
    await wide()
  } finally { off(); tell?.(1) }
}
playable.known = new Map()

export function openViewer(items, at, onleave) {
  items = [...items]
  let item, zoom = 1, x = 0, y = 0, fit = 1, media, slides, info = !!state.settings.info, off
  const stage = h('div.stage'), top = h('div.top'), strip = h('div.film'), side = h('aside.info'), foot = h('div.foot')
  const el = h('section.page.viewer', { onmousemove: () => { el.classList.remove('quiet'); clearTimeout(hush); hush = setTimeout(() => (slides || document.documentElement.classList.contains('full')) && el.classList.add('quiet'), 2200) } }, top, h('div.middle', h('div.center', stage, h('button.arrow.left', { 'aria-label': t('previous'), onclick: () => step(-1) }, icon('chevron-left', 30)), h('button.arrow.right', { 'aria-label': t('next'), onclick: () => step(1) }, icon('chevron-right', 30)), foot), side), strip)
  let hush
  const page = push({ el, title: () => item && nameOf(item.path), keys, space: true, back: () => show(at, true), end: () => { clearInterval(slides); off?.(); media?.pause?.(); onleave?.(item?.path) } })
  const stop = on('own', () => drawTop())
  off = stop

  function drawTop() {
    if (!item) return
    const act = actions([item], () => {}), liked = lib.own.favourites.has(item.path)
    top.replaceChildren(...[button('arrow-left', t('back'), () => drop(page), { only: true, key: 'Escape' }), h('div.name', h('b', nameOf(item.path)), h('small', day(item.time), ' · ', new Date(item.time).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }))),
      button('sliders-horizontal', t('edit'), edit, { cls: 'main', key: 'Ctrl+E' }),
      button('heart', liked ? t('unlike') : t('like'), act.favourite.run, { only: true, cls: liked ? 'liked' : '', key: 'F' }),
      !item.video && button('rotate-cw', t('turnRight'), () => turn(true), { only: true, key: 'R' }),
      button('info', t('info'), () => { info = !info; saveSettings({ info }); drawInfo() }, { only: true, key: 'I' }),
      button('presentation', t('slides'), slideshow, { only: true, key: 'F5' }),
      button('maximize', t('full'), () => fullscreen(), { only: true, key: 'F11' }),
      button('trash-2', t('delete'), del, { only: true, key: 'Delete' }),
      button('ellipsis', t('more'), e => menu(e.currentTarget, Object.values(actions([item], () => {})).filter(a => !a.off && a.key !== 'Ctrl+E' && a.ic !== 'trash-2')), { only: true })].filter(Boolean))
  }
  const edit = () => { media?.pause?.(); item.video ? openFilm([item]) : openPhoto(item, path => { if (path !== item.path) { items.splice(at + 1, 0, { ...item, path, modified: Date.now() }); at++ } else item.modified = Date.now() }) }
  async function del() {
    if (!await remove([item])) return
    items.splice(at, 1)
    if (!items.length) return drop(page)
    show(Math.min(at, items.length - 1))
  }
  async function turn(right) {
    try { await api('turn', { paths: [item.path], right }) } catch (e) { return toast(t('failed', e.message)) }
    item.modified = Date.now();
    [item.w, item.h] = [item.h, item.w]
    api('scan')
    show(at, true)
  }
  function show(k, again) {
    if (item === items[k] && !again) return
    at = k
    item = items[k]
    media?.pause?.()
    ;[zoom, x, y] = [1, 0, 0]
    foot.replaceChildren()
    if (item.video) playVideo()
    else {
      const wait = h('img.wait', { src: url.thumb(item), alt: '' })
      const img = media = h('img', { alt: nameOf(item.path), draggable: false })
      img.onload = () => { if (media !== img) return; wait.remove(); size() }
      img.onerror = () => { if (media === img) stage.replaceChildren(h('div.empty', icon('image-off', 44), h('p', t('cannotShow', endOf(item.path).toUpperCase())))) }
      img.src = url.view(item.path, item.modified)
      stage.replaceChildren(wait, img)
      const next = items[k + 1]
      if (next && !next.video) new Image().src = url.view(next.path, next.modified)
      foot.replaceChildren(button('zoom-out', t('zoomOut'), () => zoomTo(zoom / 1.4), { only: true, key: 'Ctrl+-' }), h('button.percent', { onclick: () => zoomTo(zoom === 1 ? 1 / fit : 1), title: t('actualSize') }, ''), button('zoom-in', t('zoomIn'), () => zoomTo(zoom * 1.4), { only: true, key: 'Ctrl++' }))
    }
    drawTop(); drawStrip(); drawInfo()
    api('window', { do: 'title', title: nameOf(item.path) })
  }
  function size() {
    if (!media?.naturalWidth) return
    const { clientWidth: w, clientHeight: g } = stage
    fit = Math.min(w / media.naturalWidth, g / media.naturalHeight, item.path.endsWith('.svg') ? 99 : 1)
    const mw = media.naturalWidth * fit * zoom, mh = media.naturalHeight * fit * zoom
    x = clamp(x, -Math.max(0, mw - w) / 2, Math.max(0, mw - w) / 2)
    y = clamp(y, -Math.max(0, mh - g) / 2, Math.max(0, mh - g) / 2)
    Object.assign(media.style, { width: mw + 'px', height: mh + 'px', left: (w - mw) / 2 + x + 'px', top: (g - mh) / 2 + y + 'px', imageRendering: fit * zoom * devicePixelRatio > 3 ? 'pixelated' : '' })
    const p = foot.querySelector('.percent')
    if (p) p.textContent = Math.round(fit * zoom * 100) + '%'
    stage.classList.toggle('grab', zoom > 1)
  }
  function zoomTo(z, cx = stage.clientWidth / 2, cy = stage.clientHeight / 2) {
    if (item.video) return
    z = clamp(z, 1, Math.max(8, 8 / fit))
    const f = z / zoom, ox = cx - stage.clientWidth / 2, oy = cy - stage.clientHeight / 2
    x = ox - (ox - x) * f; y = oy - (oy - y) * f; zoom = z
    size()
  }
  stage.addEventListener('wheel', e => { e.preventDefault(); const b = stage.getBoundingClientRect(); zoomTo(zoom * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0018)), e.clientX - b.left, e.clientY - b.top) }, { passive: false })
  stage.addEventListener('dblclick', e => { if (item.video) return fullscreen(); const b = stage.getBoundingClientRect(); zoomTo(zoom > 1 ? 1 : Math.max(2, 1 / fit), e.clientX - b.left, e.clientY - b.top) })
  stage.addEventListener('pointerdown', e => {
    if (e.button || item.video) return
    let [px, py] = [e.clientX, e.clientY]
    drag(e, m => { x += m.clientX - px; y += m.clientY - py; [px, py] = [m.clientX, m.clientY]; size() })
  })
  new ResizeObserver(size).observe(stage)

  function playVideo() {
    const own = item, v = media = h('video', { autoplay: true, playsInline: true, loop: !!state.settings.loop })
    v.volume = state.settings.volume ?? 1
    const note = h('div.making')
    stage.replaceChildren(v, note)
    stage.classList.remove('grab')
    playable(v, item.path, done => { if (media === v) note.textContent = done < 1 ? t('preparing', Math.round(done * 100)) : '' }).then(() => media === v ? v.play() : v.removeAttribute('src')).catch(() => { if (media === v) stage.replaceChildren(h('div.empty', icon('film', 44), h('p', t('cannotShow', endOf(own.path).toUpperCase())))) })
    const play = button('pause', t('play'), toggle, { only: true, key: 'Space' }), time = h('span.time', '0:00'), bar = h('input', { type: 'range', min: 0, max: 1, step: .0001, value: 0, 'aria-label': t('position') })
    bar.oninput = () => { v.currentTime = bar.value * v.duration }
    v.onplay = v.onpause = () => play.replaceChildren(icon(v.paused ? 'play' : 'pause'))
    v.ontimeupdate = () => { bar.value = v.currentTime / v.duration || 0; bar.style.setProperty('--b', bar.value * 100 + '%'); time.textContent = `${clock(v.currentTime)} / ${clock(v.duration || own.seconds)}` }
    const loud = h('input.loud', { type: 'range', min: 0, max: 1, step: .01, 'aria-label': t('volume'), oninput: () => { v.volume = loud.value; loud.style.setProperty('--b', loud.value * 100 + '%'); saveSettings({ volume: +loud.value }) } })
    loud.value = v.volume; loud.style.setProperty('--b', v.volume * 100 + '%')
    foot.replaceChildren(play, time, bar, button('volume-2', t('mute'), e => { v.muted = !v.muted; e.currentTarget.replaceChildren(icon(v.muted ? 'volume-x' : 'volume-2')) }, { only: true, key: 'M' }), loud,
      button('gauge', t('speed'), e => menu(e.currentTarget, [.25, .5, 1, 1.25, 1.5, 2].map(r => ({ text: r + '×', on: v.playbackRate === r, run: () => { v.playbackRate = r } }))), { only: true }),
      button('repeat', t('loop'), e => { v.loop = !v.loop; saveSettings({ loop: v.loop }); e.currentTarget.setAttribute('aria-pressed', String(v.loop)) }, { only: true, 'aria-pressed': String(!!v.loop) }),
      button('camera', t('snapshot'), snapshot, { only: true, key: 'S' }))
  }
  const toggle = () => media.paused ? media.play() : media.pause()
  async function snapshot() {
    const { saveBlobPicture } = await import('./photo-save.js')
    const r = await saveBlobPicture(url.still(item.path, media.currentTime), item.path.replace(/\.[^.]*$/, '') + ` ${clock(media.currentTime).replace(':', '-')}.jpg`, item)
    toast(t('saved', nameOf(r.path)), t('show'), () => { items.splice(at + 1, 0, { ...item, path: r.path, video: false, modified: Date.now() }); show(at + 1) })
    api('scan')
  }
  const step = by => { const k = at + by; if (items[k]) show(k); else if (slides) show(0) }
  function slideshow() {
    if (slides) { clearInterval(slides); slides = 0; el.classList.remove('slides', 'quiet'); return fullscreen(false) }
    fullscreen(true)
    el.classList.add('slides', 'quiet')
    let left = 0
    slides = setInterval(() => { if (item.video ? media.ended : ++left >= (state.settings.slideTime || 4)) { left = 0; step(1) } }, 1000)
  }
  function drawStrip() {
    const w = 62, n = Math.ceil(strip.clientWidth / w / 2) + 2
    strip.replaceChildren(...items.slice(Math.max(0, at - n), at + n + 1).map((i, k) => { const real = Math.max(0, at - n) + k; return h('button' + (real === at ? '.on' : ''), { 'aria-label': nameOf(i.path), style: { left: `calc(50% + ${(real - at) * w - w / 2}px)` }, onclick: () => show(real) }, h('img', { src: url.thumb(i), alt: '', draggable: false }), i.video && h('i', icon('play', 12))) }))
  }
  async function drawInfo() {
    side.hidden = !info
    if (!info) return
    const own = item, d = await api('details', { path: item.path }).catch(() => null)
    if (own !== item || !d) return
    const line = (ic, main, more) => main && h('div.line', icon(ic, 18), h('div', h('b', main), more && h('small', more)))
    const e = d.exif || {}, v = d.video, n = d.notes, stars = lib.own.stars[item.path] || 0
    side.replaceChildren(h('h2', t('info')),
      h('div.rate', [1, 2, 3, 4, 5].map(s => h('button' + (s <= stars ? '.on' : ''), { 'aria-label': `${s} ★`, onclick: () => note('stars', [item.path], true, { stars: s === stars ? 0 : s }).then(drawInfo) }, '★'))),
      line('calendar', day(item.time), new Date(item.time).toLocaleTimeString(lang, { timeZone: 'UTC' })),
      line('image', nameOf(item.path), [n.w && `${n.w} × ${n.h}`, n.w && `${(n.w * n.h / 1e6).toFixed(1)} MP`, bytes(d.size)].filter(Boolean).join(' · ')),
      v && line('film', `${v.codec.toUpperCase()} · ${Math.round(v.fps * 100) / 100} fps`, clock(v.seconds)),
      line('camera', n.camera, [e.aperture, e.time, e.focal, e.iso && 'ISO ' + e.iso].filter(Boolean).join(' · ')),
      line('aperture', e.lens), line('user', e.artist || e.copyright), line('wrench', e.software),
      n.place && h('div.line', icon('map-pin', 18), h('div', h('b', n.place.map(p => p.toFixed(5)).join(', ')), h('button.link', { onclick: () => api('open', { address: `https://www.openstreetmap.org/?mlat=${n.place[0]}&mlon=${n.place[1]}#map=15/${n.place[0]}/${n.place[1]}` }) }, t('onMap')))),
      line('folder', folderOf(item.path)))
  }
  function keys(k) {
    switch (k) {
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': step(-1); return true
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': step(1); return true
      case 'Home': show(0); return true
      case 'End': show(items.length - 1); return true
      case 'Space': if (item.video) toggle(); else slides ? slideshow() : step(1); return true
      case 'Escape': if (slides) { slideshow(); return true } return
      case 'F5': slideshow(); return true
      case 'Ctrl+E': case 'E': edit(); return true
      case 'F': actions([item]).favourite.run(); return true
      case 'R': if (!item.video) turn(true); return true
      case 'Shift+R': if (!item.video) turn(false); return true
      case 'I': info = !info; saveSettings({ info }); drawInfo(); return true
      case 'M': if (item.video) media.muted = !media.muted; return true
      case 'S': if (item.video) snapshot(); return true
      case ',': case '.': if (item.video) { media.pause(); media.currentTime += k === '.' ? 1 / 30 : -1 / 30 } return true
      case 'Ctrl++': case 'Ctrl+=': case '+': case '=': zoomTo(zoom * 1.4); return true
      case 'Ctrl+-': case '-': zoomTo(zoom / 1.4); return true
      case 'Ctrl+0': zoomTo(1); return true
      case 'Ctrl+1': zoomTo(1 / fit); return true
      case 'Ctrl+C': if (!item.video) actions([item]).copy.run(); return true
      case 'Ctrl+P': if (!item.video) print([item]); return true
      case 'F2': actions([item], () => drop(page)).rename.run(); return true
      case 'Delete': case 'Backspace': del(); return true
      case '0': case '1': case '2': case '3': case '4': case '5': note('stars', [item.path], true, { stars: +k }).then(drawInfo); return true
    }
  }
  show(at)
  return page
}
