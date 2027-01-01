// All pictures and videos of one place, by day. Only the rows that can be seen exist, so a hundred thousand are no burden.
import { api, ask, askText, button, clamp, clock, dialog, endOf, folderOf, h, icon, lang, menu, nameOf, number, on, safely, saveSettings, select, state, t, toast, url, failed, bytes } from './core.js'
import { itemsOf, lib, matches, note } from './items.js'
import { addFolder, go, openFilm, openPhoto } from './app.js'
import { openViewer } from './viewer.js'

export const day = (time, style = { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) => new Date(time).toLocaleDateString(lang, { ...style, timeZone: 'UTC' })

export class Library {
  constructor() {
    this.chosen = new Set()
    this.text = ''
    this.el = h('main.library')
    this.draw()
    on('reading', r => { this.state.textContent = r.done < r.all ? t('reading', number(r.done), number(r.all)) : '' })
    on('library', r => { if (!r.reading) this.state.textContent = '' })
    new ResizeObserver(() => { if (this.el.clientWidth !== this.wide) this.lay() }).observe(this.el)
  }
  draw() {
    this.search = h('input', { type: 'search', placeholder: t('search'), value: this.text, 'aria-label': t('search'), oninput: () => { this.text = this.search.value; this.refresh() } })
    this.state = h('small.state')
    this.name = h('h1')
    const size = h('input', { type: 'range', min: 90, max: 340, value: state.settings.tile || 170, 'aria-label': t('tileSize'), title: t('tileSize'), oninput: () => { state.settings.tile = +size.value; this.lay() }, onchange: () => saveSettings({}) })
    this.size = size
    this.bar = h('div.bar')
    this.list = h('div.tiles', { tabIndex: 0, onscroll: () => this.paint(), onpointerdown: e => this.band(e), oncontextmenu: e => this.menu(e) })
    this.space = h('div.space')
    this.list.append(this.space)
    this.el.replaceChildren(h('header', this.name, this.state, h('label.search', icon('search', 18), this.search),
      select([['taken', t('byTaken')], ['old', t('byOld')], ['added', t('byChanged')], ['name', t('byName')], ['size', t('bySize')]], state.settings.sort || 'taken', v => { saveSettings({ sort: v }); this.refresh() }, { 'aria-label': t('sort'), title: t('sort') }), size), this.bar, this.list)
    if (this.place) this.refresh()
  }
  show(place) {
    this.place = place
    this.chosen.clear()
    this.refresh()
    this.list.scrollTop = 0
  }
  refresh() {
    const p = this.place
    if (!p) return
    this.name.textContent = p.kind === 'album' ? lib.own.albums.find(a => a.id === p.id)?.name || '' : p.kind === 'label' ? p.name : p.path ? nameOf(p.path) || p.path : t(p.kind)
    let items = itemsOf(p)
    if (this.text.trim()) items = items.filter(i => matches(i, this.text))
    const sort = state.settings.sort || 'taken'
    const by = { old: (a, b) => a.time - b.time, added: (a, b) => b.modified - a.modified, name: (a, b) => nameOf(a.path).localeCompare(nameOf(b.path), lang, { numeric: true }), size: (a, b) => b.size - a.size }[sort]
    if (by) items = [...items].sort(by)
    this.items = items
    const there = new Set(items.map(i => i.path))
    for (const c of this.chosen) if (!there.has(c)) this.chosen.delete(c)
    this.groups = sort === 'taken' || sort === 'old'
    this.lay()
    this.drawBar()
  }
  /** Finds the place of every tile. */
  lay() {
    const wide = this.wide = this.el.clientWidth
    if (!wide || !this.items) return
    const gap = 6, inner = this.list.clientWidth - 32, goal = +this.size.value
    const n = Math.max(2, Math.round((inner + gap) / (goal + gap))), side = (inner + gap) / n - gap
    this.rows = []
    let y = 4, last = null, row = null
    this.items.forEach((item, k) => {
      const d = this.groups ? Math.floor(item.time / 864e5) : 0
      if (d !== last) {
        if (row) y += side + gap
        if (this.groups) { this.rows.push({ y, h: 40, head: item.time, from: k }); y += 40 }
        last = d; row = null
      } else if (row && row.items.length === n) { y += side + gap; row = null }
      if (!row) { row = { y, h: side, items: [] }; this.rows.push(row) }
      row.items.push(k)
    })
    if (row) y += side + gap
    Object.assign(this, { side, gap, n })
    this.space.style.height = y + 90 + 'px'
    this.space.replaceChildren()
    this.shown = new Map()
    if (!this.items.length) this.space.append(this.empty())
    this.paint()
  }
  empty() {
    if (this.text.trim()) return h('div.empty', icon('search-x', 44), h('p', t('nothingFound')))
    const start = ['all', 'photos', 'videos'].includes(this.place.kind)
    return h('div.empty', start ? h('img', { src: 'logo.png', alt: '' }) : icon('image', 44), h('h2', start ? t('emptyTitle') : t('emptyPlace')), h('p', start ? t('emptyText') : ''), start && button('folder-plus', t('addFolder'), safely(addFolder), { cls: 'main' }))
  }
  paint() {
    if (!this.rows) return
    const top = this.list.scrollTop - 600, end = this.list.scrollTop + this.list.clientHeight + 600
    let a = 0, b = this.rows.length
    while (a < b) { const m = a + b >> 1; if (this.rows[m].y + this.rows[m].h < top) a = m + 1; else b = m }
    const now = new Set()
    for (let r = a; r < this.rows.length && this.rows[r].y < end; r++) {
      now.add(r)
      if (this.shown.has(r)) continue
      const row = this.rows[r]
      const made = row.items ? row.items.map((k, x) => this.tile(k, x, row.y)) : [this.dayHead(row)]
      this.shown.set(r, made)
      this.space.append(...made)
    }
    for (const [r, made] of this.shown) if (!now.has(r)) { made.forEach(e => e.remove()); this.shown.delete(r) }
  }
  dayHead(row) {
    const all = () => { const d = Math.floor(row.head / 864e5), o = []; for (let k = row.from; k < this.items.length && Math.floor(this.items[k].time / 864e5) === d; k++) o.push(this.items[k].path); return o }
    return h('button.day', { style: { top: row.y + 'px' }, title: t('chooseDay'), onclick: () => { const p = all(), every = p.every(x => this.chosen.has(x)); p.forEach(x => every ? this.chosen.delete(x) : this.chosen.add(x)); this.mark() } }, day(row.head))
  }
  tile(k, x, y) {
    const i = this.items[k], o = lib.own
    const e = h('div.tile' + (this.chosen.has(i.path) ? '.on' : ''), { style: { left: 16 + x * (this.side + this.gap) + 'px', top: y + 'px', width: this.side + 'px', height: this.side + 'px' }, title: nameOf(i.path) })
    e.k = k
    const img = h('img', { alt: nameOf(i.path), decoding: 'async', draggable: false, onerror: () => img.replaceWith(h('div.broken', icon(i.video ? 'film' : 'image-off', 28), h('small', endOf(i.path).toUpperCase()))) })
    img.src = url.thumb(i, this.side * devicePixelRatio > 380)
    e.append(img, h('i.tick', icon('check', 14)), ...[i.video && h('span.time', icon('play', 11), clock(i.seconds)), o.favourites.has(i.path) && h('i.fav', icon('heart', 15)), o.stars[i.path] && h('span.stars', '★'.repeat(o.stars[i.path]))].filter(Boolean))
    return e
  }
  mark() {
    for (const e of this.space.querySelectorAll('.tile')) e.classList.toggle('on', this.chosen.has(this.items[e.k].path))
    this.list.classList.toggle('choosing', this.chosen.size > 0)
    this.drawBar()
  }
  /** A press on a tile chooses or opens it, and a pull over the ground chooses all it touches. */
  band(e) {
    if (e.button || e.offsetX > this.list.clientWidth) return
    const tile = e.target.closest('.tile'), many = e.ctrlKey || e.metaKey
    if (e.target.closest('.day,.empty')) return
    if (tile) {
      const path = this.items[tile.k].path
      const done = up => {
        if (Math.hypot(up.clientX - e.clientX, up.clientY - e.clientY) > 6) return
        if (e.shiftKey && this.last !== undefined) {
          const [a, b] = [this.last, tile.k].sort((x, y) => x - y)
          for (let k = a; k <= b; k++) this.chosen.add(this.items[k].path)
        } else if (many || e.target.closest('.tick') || this.chosen.size) {
          if (!this.chosen.delete(path)) this.chosen.add(path)
          this.last = tile.k
        } else { this.last = tile.k; return this.open(tile.k) }
        this.mark()
      }
      return addEventListener('pointerup', done, { once: true })
    }
    const box = this.list.getBoundingClientRect(), x0 = e.clientX - box.left, y0 = e.clientY - box.top + this.list.scrollTop
    const before = many || e.shiftKey ? new Set(this.chosen) : new Set(), frame = h('div.band')
    let pulled = false
    const move = m => {
      const x = clamp(m.clientX - box.left, 0, box.width), y = clamp(m.clientY - box.top, -20, box.height + 20) + this.list.scrollTop
      if (!pulled && Math.hypot(x - x0, y - y0) < 6) return
      if (!pulled) { pulled = true; this.space.append(frame) }
      const [l, r, u, d] = [Math.min(x, x0), Math.max(x, x0), Math.min(y, y0), Math.max(y, y0)]
      Object.assign(frame.style, { left: l + 'px', top: u + 'px', width: r - l + 'px', height: d - u + 'px' })
      if (m.clientY > box.bottom - 20) this.list.scrollTop += 16
      if (m.clientY < box.top + 20) this.list.scrollTop -= 16
      this.chosen = new Set(before)
      for (const row of this.rows) if (row.items && row.y < d && row.y + row.h > u) row.items.forEach((k, c) => { const at = 16 + c * (this.side + this.gap); if (at < r && at + this.side > l) this.chosen.add(this.items[k].path) })
      this.mark()
    }
    const end = () => { removeEventListener('pointermove', move); frame.remove(); if (!pulled && !many) { this.chosen.clear(); this.mark() } }
    addEventListener('pointermove', move)
    addEventListener('pointerup', end, { once: true })
  }
  open(k) { openViewer(this.items, k, i => this.reveal(i)) }
  reveal(path) {
    const k = this.items.findIndex(i => i.path === path), row = this.rows.find(r => r.items?.includes(k))
    if (row && (row.y < this.list.scrollTop || row.y + row.h > this.list.scrollTop + this.list.clientHeight)) this.list.scrollTop = row.y - 80
    if (k >= 0) this.last = k
  }
  get picked() { return this.items.filter(i => this.chosen.has(i.path)) }
  drawBar() {
    const n = this.chosen.size
    this.bar.classList.toggle('on', n > 0)
    if (!n) return this.bar.replaceChildren(h('span.count', t('count', number(this.items.length)), ' · ', bytes(this.items.reduce((s, i) => s + i.size, 0))))
    const items = this.picked, act = actions(items, () => { this.chosen.clear(); this.mark() })
    const show = (id, cls) => { const a = act[id]; return a && !a.off && button(a.ic, a.text, a.run, { cls, only: !['edit', 'film'].includes(id) }) }
    this.bar.replaceChildren(h('span.count', t('chosen', number(n)), ' · ', bytes(items.reduce((s, i) => s + i.size, 0))),
      ...['edit', 'film', 'favourite', 'album', 'turn', 'batch', 'collage', 'cloudshare', 'compress', 'delete'].map(id => show(id)).filter(Boolean),
      button('ellipsis', t('more'), e => menu(e.currentTarget, Object.values(act).filter(a => !a.off)), { only: true }), h('span.grow'), button('x', t('unchoose'), () => { this.chosen.clear(); this.mark() }, { only: true, key: 'Escape' }))
  }
  menu(e) {
    const tile = e.target.closest('.tile')
    if (!tile) return menu(e, [{ ic: 'clipboard-paste', text: t('paste'), key: 'Ctrl+V', run: () => this.paste() }, { ic: 'folder-plus', text: t('addFolder'), run: safely(addFolder) }, { ic: 'refresh-cw', text: t('refresh'), key: 'F5', run: () => api('scan') }])
    const path = this.items[tile.k].path
    if (!this.chosen.has(path)) { this.chosen = new Set([path]); this.mark() }
    menu(e, [{ ic: 'eye', text: t('open'), key: 'Enter', run: () => this.open(tile.k) }, ...Object.values(actions(this.picked, () => { this.chosen.clear(); this.mark() }, this.place)).filter(a => !a.off)])
  }
  paste = safely(async () => { const path = await api('paste'); openPhoto({ path, modified: Date.now(), w: 0, h: 0 }) })
  keys(k) {
    const items = this.picked, act = items.length ? actions(items, () => { this.chosen.clear(); this.mark() }) : {}
    const run = a => a && !a.off && (a.run(), true)
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -this.n, ArrowDown: this.n, 'Shift+ArrowLeft': -1, 'Shift+ArrowRight': 1, 'Shift+ArrowUp': -this.n, 'Shift+ArrowDown': this.n }[k]
    if (step && this.items.length) {
      const to = this.last === undefined ? 0 : clamp(this.last + step, 0, this.items.length - 1)
      if (!k.startsWith('Shift')) this.chosen.clear()
      this.chosen.add(this.items[to].path)
      this.last = to
      this.reveal(this.items[to].path)
      this.mark()
      return true
    }
    switch (k) {
      case 'Ctrl+A': this.items.forEach(i => this.chosen.add(i.path)); this.mark(); return true
      case 'Escape': if (this.chosen.size) { this.chosen.clear(); this.mark(); return true } if (this.text) { this.text = this.search.value = ''; this.refresh(); return true } return
      case 'Enter': case 'Space': if (items.length) this.open(this.items.indexOf(items[0])); return true
      case 'Ctrl+F': this.search.focus(); this.search.select(); return true
      case 'Ctrl+V': this.paste(); return true
      case 'F5': api('scan'); return true
      case 'Ctrl+O': openFiles(); return true
      case 'Ctrl+E': return run(act.edit)
      case 'Ctrl+C': return run(act.copy)
      case 'Delete': case 'Backspace': return run(act.delete)
      case 'F2': return run(act.rename)
      case 'F': return run(act.favourite)
      case 'R': return run(act.turn)
      case '0': case '1': case '2': case '3': case '4': case '5': if (items.length) note('stars', items.map(i => i.path), true, { stars: +k }); return true
      case 'Ctrl++': case 'Ctrl+=': case 'Ctrl+-': this.size.value = +this.size.value + (k === 'Ctrl+-' ? -30 : 30); saveSettings({ tile: +this.size.value }); this.lay(); return true
    }
  }
}
export const openFiles = safely(async () => {
  const paths = await api('choose', { kind: 'files', title: t('open') })
  if (paths.length) { const g = await api('given', { paths }); const { fromRow } = await import('./items.js'); const items = g.items.map(fromRow); openViewer(items, Math.max(0, items.findIndex(i => i.path === g.show))) }
})

/** Everything that can be done with some files. The menus and bars pick from this. */
export function actions(items, done = () => {}, place) {
  const paths = items.map(i => i.path), one = items.length === 1 && items[0], o = lib.own, has = id => state.start.companions.includes(id)
  const photos = items.filter(i => !i.video), liked = paths.every(p => o.favourites.has(p)), away = paths.every(p => o.hidden.has(p))
  const give = to => safely(async () => { try { await api('give', { to, paths }) } catch (e) { if (e.message === 'many') toast(t('tooMany')); else throw e } })
  return {
    edit: { ic: 'sliders-horizontal', text: t('edit'), key: 'Ctrl+E', off: !one, run: () => one.video ? openFilm([one]) : openPhoto(one) },
    film: { ic: 'film', text: t('makeFilm'), off: one && one.video, run: () => { done(); openFilm(items) } },
    collage: { ic: 'layout-grid', text: t('collage'), off: photos.length < 2 || photos.length > 12, run: () => import('./collage.js').then(m => m.openCollage(photos)) },
    batch: { ic: 'layers', text: t('batch'), off: !photos.length, run: () => import('./batch.js').then(m => m.openBatch(photos)) },
    turn: { ic: 'rotate-cw', text: t('turnRight'), key: 'R', off: !photos.length || photos.length !== items.length, run: safely(async () => { await api('turn', { paths }); api('scan') }) },
    s1: { sep: true, text: '' },
    favourite: { ic: liked ? 'heart-off' : 'heart', text: liked ? t('unlike') : t('like'), key: 'F', run: () => note('favourite', paths, !liked) },
    album: { ic: 'book-plus', text: t('toAlbum'), run: () => toAlbum(paths, done) },
    unalbum: { ic: 'book-minus', text: t('fromAlbum'), off: place?.kind !== 'album', run: () => { note('album-items', paths, false, { id: place.id }); done() } },
    label: { ic: 'tag', text: t('label'), run: () => labels(paths) },
    hide: { ic: away ? 'eye' : 'eye-off', text: away ? t('unhide') : t('hide'), run: () => { note('hidden', paths, !away); done() } },
    s2: { sep: true, text: '' },
    copy: { ic: 'copy', text: t('copyPicture'), key: 'Ctrl+C', off: !one || one.video, run: safely(async () => { const { copyPicture } = await import('./photo-save.js'); await copyPicture(one); toast(t('copied')) }) },
    rename: { ic: 'pencil', text: t('rename'), key: 'F2', off: !one, run: safely(async () => {
      const name = await askText(t('rename'), nameOf(one.path), t('rename'), nameOf(one.path).lastIndexOf('.'))
      if (!name || name === nameOf(one.path)) return
      try { await api('rename', { path: one.path, name }); const { reload } = await import('./items.js'); done(); await reload() } catch (e) { toast(t({ name: 'badName', exists: 'nameTaken' }[e.message] || 'failed', e.message)) }
    }) },
    cloudshare: { ic: 'send', text: t('csSend'), run: () => import('./cloudshare.js').then(m => m.sendWith(items)) },
    copyTo: { ic: 'folder-input', text: t('copyTo'), run: safely(async () => { const to = await api('choose', { kind: 'folder', title: t('copyTo') }); if (to) { await api('bring', { paths, to }); toast(t('copiedTo', number(paths.length), nameOf(to))); api('scan') } }) },
    moveTo: { ic: 'folder-symlink', text: t('moveTo'), run: safely(async () => { const to = await api('choose', { kind: 'folder', title: t('moveTo') }); if (to) { await api('bring', { paths, to, take: true }); done(); toast(t('movedTo', number(paths.length), nameOf(to))); api('scan') } }) },
    reveal: { ic: 'folder-open', text: has('explorer') ? t('inExplorer') : t('reveal'), off: !one, run: safely(() => api('reveal', { path: one.path })) },
    wallpaper: { ic: 'monitor', text: t('wallpaper'), off: !one || one.video, run: safely(async () => { await api('wallpaper', { path: one.path }); toast(t('wallpaperDone')) }) },
    print: { ic: 'printer', text: t('print'), key: 'Ctrl+P', off: !photos.length || photos.length !== items.length, run: () => print(photos) },
    s3: { sep: true, text: '', off: !has('compress') && !has('antivirus') && !(has('media') && one?.video) },
    compress: { ic: 'file-archive', text: t('inCompress'), off: !has('compress'), run: give('compress') },
    antivirus: { ic: 'shield-check', text: t('inAntivirus'), off: !has('antivirus'), run: give('antivirus') },
    media: { ic: 'circle-play', text: t('inMedia'), off: !has('media') || !one?.video, run: give('media') },
    s4: { sep: true, text: '' },
    delete: { ic: 'trash-2', text: t('delete'), key: 'Delete', danger: true, run: () => remove(items).then(d => d && done()) },
  }
}
export async function remove(items) {
  if (!await ask(items.length === 1 ? t('deleteOne', nameOf(items[0].path)) : t('deleteMany', number(items.length)), t('deleteText'), t('delete'), true)) return false
  try { await api('delete', { paths: items.map(i => i.path) }) } catch (e) { failed(e) }
  await (await import('./items.js')).reload()
  return true
}
function toAlbum(paths, done) {
  dialog(close => {
    const add = async id => { close(); await note('album-items', paths, true, { id }); done(); toast(t('inAlbum', lib.own.albums.find(a => a.id === id).name), t('open'), () => go({ kind: 'album', id })) }
    return [h('h2', t('toAlbum')), h('div.list', lib.own.albums.map(a => h('button.place', { onclick: () => add(a.id) }, icon('book-image', 18), h('span', a.name), h('small', a.items.length)))),
      h('div.row.end', h('button', { onclick: () => close() }, t('cancel')), button('plus', t('newAlbum'), async () => { close(); const name = await askText(t('newAlbum'), '', t('create')); if (name) { const { id } = await note('album-new', paths, true, { name }); done(); go({ kind: 'album', id }) } }, { cls: 'main' }))]
  })
}
function labels(paths) {
  dialog(close => {
    const list = h('div.chips'), input = h('input', { placeholder: t('newLabel'), maxLength: 40, onkeydown: e => { if (e.key === 'Enter' && input.value.trim()) { note('label', paths, true, { name: input.value.trim() }).then(draw); input.value = '' } } })
    const draw = () => list.replaceChildren(...Object.entries(lib.own.labels).map(([name, s]) => { const all = paths.every(p => s.has(p)); return h('button.chip', { 'aria-pressed': String(all), onclick: () => note('label', paths, !all, { name }).then(draw) }, name) }))
    draw()
    return [h('h2', t('label')), list, input, h('div.row.end', h('button.main', { onclick: () => close() }, t('done')))]
  })
}
export function print(items) {
  const paper = document.getElementById('paper')
  let left = items.length
  const ready = () => { if (!--left) setTimeout(() => api('window', { do: 'print' }), 100) }
  paper.replaceChildren(...items.map(i => h('div', h('img', { src: url.view(i.path, i.modified), onload: ready, onerror: ready }))))
}
