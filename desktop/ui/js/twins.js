// Finds photos and videos that are there more than once.
import { api, button, bytes, h, nameOf, number, on, safely, t, url, folderOf } from './core.js'
import { drop, push } from './app.js'
import { lib } from './items.js'
import { remove } from './library.js'
import { openViewer } from './viewer.js'

export async function openTwins() {
  const body = h('div.twins'), count = h('small'), go = button('trash-2', t('delete'), safely(async () => { const list = [...chosen].map(p => lib.by.get(p)).filter(Boolean); if (list.length && await remove(list)) { groups.forEach(g => { g.items = g.items.filter(p => !chosen.has(p)) }); groups = groups.filter(g => g.items.length > 1); chosen.clear(); draw() } }), { cls: 'danger', disabled: true })
  const extra = button('list-checks', t('chooseTwins'), () => { chosen.clear(); groups.filter(g => g.equal).forEach(g => best(g).slice(1).forEach(p => chosen.add(p))); draw() })
  const el = h('section.page', h('div.top', button('arrow-left', t('back'), () => drop(page), { only: true, key: 'Escape' }), h('div.name', h('b', t('twins')), count), extra, go), h('div.scroll', body))
  const chosen = new Set(), off = on('twins', s => { count.textContent = t('reading', number(s.done), number(s.all)) })
  const page = push({ el, title: () => t('twins'), end: off })
  let groups = []
  body.append(h('p.hint', t('searching')))
  const got = await api('twins')
  off()
  groups = got.map(g => ({ items: g.paths, equal: g.equal }))
  /** The largest picture first, then the oldest. */
  const best = g => [...g.items].sort((a, b) => { const x = lib.by.get(a), y = lib.by.get(b); return x && y ? y.w * y.h - x.w * x.h || y.size - x.size || x.modified - y.modified || a.length - b.length : 0 })
  function draw() {
    const size = [...chosen].reduce((s, p) => s + (lib.by.get(p)?.size || 0), 0)
    count.textContent = groups.length ? t('twinsFound', number(groups.length)) + (chosen.size ? ' · ' + t('chosen', number(chosen.size)) + ' · ' + bytes(size) : '') : ''
    go.disabled = !chosen.size
    extra.hidden = !groups.some(g => g.equal)
    body.replaceChildren(...groups.length ? groups.map(g => h('section', h('h3', g.equal ? t('sameFile') : t('looksSame')), h('div', best(g).map((p, n) => {
      const i = lib.by.get(p)
      return i && h('label', { title: p }, h('img', { src: url.thumb(i), alt: '', onclick: e => { e.preventDefault(); openViewer(best(g).map(k => lib.by.get(k)).filter(Boolean), n) } }), h('input', { type: 'checkbox', checked: chosen.has(p), onchange: e => { e.target.checked ? chosen.add(p) : chosen.delete(p); draw() } }), h('b', nameOf(p)), h('small', [i.w && `${i.w} × ${i.h}`, bytes(i.size)].filter(Boolean).join(' · ')), h('small', nameOf(folderOf(p))))
    })))) : [h('div.empty', h('p', t('noTwins')))])
  }
  draw()
}
