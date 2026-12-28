// Choosing pictures and videos from the library or from any folder.
import { api, button, clock, dialog, h, nameOf, safely, t, url } from './core.js'
import { fromRow, itemsOf } from './items.js'

export const soundEnds = ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus', 'wma', 'aiff', 'aif']
/** Asks for files with the window of the system and gives them as items. */
export async function fromComputer(title) {
  const paths = await api('choose', { kind: 'files', title })
  return paths.length ? itemsFrom(paths) : []
}
export async function itemsFrom(paths) { const g = await api('given', { paths }); return g.items.map(fromRow).filter(i => paths.includes(i.path)) }

/** Shows the library. Ends with the chosen items, in the order they were chosen. */
export const pick = (kind = 'all', { many = true, title = t('addMedia') } = {}) => dialog(close => {
  const chosen = [], grid = h('div.picker'), search = h('input', { type: 'search', placeholder: t('search'), oninput: () => { shown = 120; draw() } }), go = h('button.main', { onclick: () => close(chosen), disabled: true }, t('add'))
  let shown = 120
  function draw() {
    const words = search.value.trim().toLowerCase(), all = itemsOf({ kind }).filter(i => !words || nameOf(i.path).toLowerCase().includes(words))
    grid.replaceChildren(...all.slice(0, shown).map(i => {
      const b = h('button', { title: nameOf(i.path), 'aria-pressed': 'false', onclick: () => {
        if (!many) return close([i])
        const n = chosen.indexOf(i)
        n < 0 ? chosen.push(i) : chosen.splice(n, 1)
        mark(); go.disabled = !chosen.length
      }, ondblclick: () => close(chosen.length ? chosen : [i]) }, h('img', { src: url.thumb(i), alt: nameOf(i.path), loading: 'lazy' }), i.video && h('span.time', clock(i.seconds)), h('i'))
      b.i = i
      return b
    }), all.length ? '' : h('p.hint', t('nothingFound')))
    mark()
  }
  const mark = () => { for (const b of grid.children) if (b.i) { const n = chosen.indexOf(b.i); b.setAttribute('aria-pressed', String(n >= 0)); b.lastChild.textContent = n >= 0 ? n + 1 : '' } }
  grid.addEventListener('scroll', () => { if (grid.scrollTop + grid.clientHeight > grid.scrollHeight - 300 && shown < itemsOf({ kind }).length) { shown += 120; const at = grid.scrollTop; draw(); grid.scrollTop = at } })
  draw()
  return [h('h2', title), search, grid, h('div.row.end', button('folder-open', t('fromComputer'), safely(async () => { const i = await fromComputer(title); if (i.length) close(i) })), h('span.grow'), h('button', { onclick: () => close() }, t('cancel')), many && go)]
}, { cls: 'wide' })

