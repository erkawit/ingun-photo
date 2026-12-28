// The same changes for many photos at once.
import { api, button, choice, failed, field, folderOf, h, join, nameOf, safely, select, slider, state, stemOf, endOf, t, toast, toggle, url } from './core.js'
import { drop, push } from './app.js'
import { FLAT } from './gl.js'
import { looks } from './looks.js'
import { Photo, automatic, fresh, outputSize } from './photo-draw.js'
import { itemsFrom, pick } from './pick.js'
import { canWrite, formats, resized, writeCanvas } from './photo-save.js'

export async function openBatch(items) {
  if (!items.length) { items = await pick('photos', { title: t('batch') }); if (!items?.length) return }
  items = items.filter(i => !i.video)
  const o = { auto: false, look: 'none', amount: 100, size: 'same', side: 2048, percent: 50, end: 'same', quality: state.settings.quality || 92, info: state.settings.keepInfo !== false, place: !!state.settings.keepPlace, mark: '', spot: 'right', name: 'same', words: '', folder: join(folderOf(items[0].path), t('editedFolder')) }
  let busy = false, stop = false
  const list = h('div.batch'), panel = h('aside.panel'), bar = h('progress', { max: 1, value: 0, hidden: true }), count = h('small'), go = button('check', t('start'), () => busy ? (stop = true) : run(), { cls: 'main' })
  const el = h('section.page.editor', h('div.top', button('arrow-left', t('back'), () => drop(page), { only: true, key: 'Escape' }), h('div.name', h('b', t('batch')), count), button('image-plus', t('addMedia'), safely(async () => { const i = await pick('photos'); if (i?.length) add(i) })), go), bar, h('div.middle', h('div.center', h('div.scroll', list)), panel))
  const page = push({ el, title: () => t('batch'), leave: async () => !busy, drop: async p => add(await itemsFrom(p)) })
  const add = more => { items.push(...more.filter(i => !i.video && !items.some(k => k.path === i.path))); draw() }
  function draw() {
    count.textContent = t('count', items.length)
    list.replaceChildren(...items.map(i => { const e = h('div', { title: nameOf(i.path) }, h('img', { src: url.thumb(i), alt: '' }), h('small', nameOf(i.path)), button('x', t('unchoose'), () => { if (busy) return; items.splice(items.indexOf(i), 1); items.length ? draw() : drop(page) }, { only: true })); i.view = e; return e }))
  }
  function show() {
    const folder = h('small', o.folder), set = (k, v) => { o[k] = v; show() }
    panel.replaceChildren(...[h('h2', t('batch')),
      h('h3', t('adjust')), toggle(t('autoBetter'), o.auto, v => { o.auto = v }), field(t('looks'), select(looks.map(l => [l, t('look_' + l)]), o.look, v => set('look', v))), o.look !== 'none' && slider(t('strength'), o.amount, { min: 0, max: 100, usual: 100, input: v => { o.amount = v } }),
      h('h3', t('size')), choice([['same', t('original')], ['side', t('longSide')], ['percent', '%']], o.size, v => set('size', v)), o.size === 'side' && h('div.chips', [1080, 1600, 2048, 3840].map(v => h('button.chip', { 'aria-pressed': String(o.side === v), onclick: () => set('side', v) }, v + ' px')), h('input', { type: 'number', min: 16, max: 16384, value: o.side, style: 'width:6.5rem', 'aria-label': t('longSide'), onchange: e => set('side', Math.min(16384, Math.max(16, +e.target.value || 2048))) })), o.size === 'percent' && slider('%', o.percent, { min: 5, max: 200, usual: 50, input: v => { o.percent = v } }),
      h('h3', t('format')), field(t('format'), select([['same', t('original')], ...formats], o.end, v => set('end', v))), !['png', 'tiff', 'bmp', 'ico'].includes(o.end) && slider(t('quality'), o.quality, { min: 10, max: 100, usual: 92, input: v => { o.quality = v } }), toggle(t('keepInfo'), o.info, v => { o.info = v }), toggle(t('keepPlace'), o.place, v => { o.place = v }),
      h('h3', t('watermark')), h('input', { value: o.mark, placeholder: t('watermarkHint'), maxLength: 80, oninput: e => { o.mark = e.target.value } }), choice([['left', t('left')], ['middle', t('middle')], ['right', t('right')]], o.spot, v => { o.spot = v }),
      h('h3', t('name')), choice([['same', t('original')], ['new', t('newName')]], o.name, v => set('name', v)), o.name === 'new' && h('input', { value: o.words, placeholder: t('newNameHint'), maxLength: 80, oninput: e => { o.words = e.target.value } }),
      h('h3', t('folder')), folder, button('folder-open', t('change'), safely(async () => { const f = await api('choose', { kind: 'folder', folder: folderOf(o.folder) }); if (f) set('folder', f) }))].flat().filter(Boolean))
  }
  async function run() {
    busy = true; stop = false
    panel.inert = true
    bar.hidden = false; bar.value = 0
    go.lastChild.textContent = t('stop')
    const photo = new Photo(), done = []
    let bad = 0
    for (const [n, i] of items.entries()) {
      if (stop) break
      try {
        await photo.open(i.path, i.modified)
        const r = fresh(), most = photo.painter.most
        if (o.auto) r.adj = { ...FLAT, ...automatic(photo) }
        if (o.look !== 'none') r.look = { id: o.look, amount: o.amount }
        if (o.mark.trim()) r.layers = [{ kind: 'text', text: o.mark.trim(), font: 'Anuphan', bold: true, size: .045, x: 0, y: .95, color: '#ffffff', shadow: 45, alpha: 75, spot: o.spot }]
        await photo.ready(r)
        let [w, g] = outputSize(r, photo.w, photo.h)
        const f = Math.min(1, most / Math.max(w, g))
        if (r.layers[0]) place(r.layers[0], w / g)
        let c = photo.finish(r, Math.max(1, Math.round(w * f)), Math.max(1, Math.round(g * f)))
        const k = o.size === 'side' ? Math.min(1, o.side / Math.max(w, g)) : o.size === 'percent' ? o.percent / 100 : 1
        w = Math.max(1, Math.min(16384, Math.round(w * k))); g = Math.max(1, Math.min(16384, Math.round(g * k)))
        if (c.width !== w || c.height !== g) c = resized(c, w, g)
        const end = o.end !== 'same' ? o.end : canWrite(endOf(i.path)) ? endOf(i.path) : 'jpg', name = o.name === 'new' && o.words.trim() ? `${o.words.trim().replace(/[\\/:*?"<>|]/g, '-')} ${String(n + 1).padStart(String(items.length).length, '0')}` : stemOf(i.path)
        done.push(await writeCanvas(c, join(o.folder, `${name}.${end}`), { quality: o.quality, source: i.path, keepInfo: o.info, keepPlace: o.place }))
        i.view.classList.add('ok')
      } catch (e) { console.warn(e); bad++; i.view.classList.add('bad') }
      bar.value = (n + 1) / items.length
    }
    photo.end()
    busy = false; panel.inert = false; bar.hidden = true
    go.lastChild.textContent = t('start')
    api('scan')
    if (done.length) toast(t('batchDone', done.length) + (bad ? ' ' + t('batchBad', bad) : ''), t('reveal'), () => api('reveal', { path: done[0].path }), 12000)
    else if (bad) failed(t('batchBad', bad))
    openBatch.done = done
  }
  /** Puts the text into its corner. Its width follows from the letters. */
  function place(l, shape) {
    const x = document.createElement('canvas').getContext('2d')
    x.font = '700 100px Anuphan'
    const wide = x.measureText(l.text).width / 100 * l.size / shape
    if (wide > .9) l.size *= .9 / wide
    l.x = l.spot === 'middle' ? .5 : l.spot === 'left' ? .025 + Math.min(.45, wide / 2) : .975 - Math.min(.45, wide / 2)
  }
  draw(); show()
}
