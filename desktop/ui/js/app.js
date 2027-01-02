// The frame around the pages: the sidebar, the look, keys that work everywhere, and what comes from outside.
import { api, ask, button, h, icon, isOpen, listen, menu, on, press, safely, saveSettings, setLanguage, state, t, toast, typing, askText, clamp, drag } from './core.js'
import { lib, note, put, reload, fromRow, forgetWords } from './items.js'
import { Library } from './library.js'
import { openViewer } from './viewer.js'
import { settingsPage } from './settings.js'
import { lookForUpdate, updateSpot } from './update.js'
import { startCloudShare } from './cloudshare.js'

const app = document.getElementById('app')
const system = matchMedia('(prefers-color-scheme: dark)')
/** Pages that lie over the library, the topmost last: {el, keys(name, event), leave()}. */
const pages = []
let library, side

export function applyLook() {
  const { theme = 'system', size = 100 } = state.settings
  document.documentElement.dataset.theme = theme === 'system' ? (system.matches ? 'dark' : 'light') : theme
  document.documentElement.style.setProperty('--size', size / 100)
  document.documentElement.classList.toggle('still', !!state.settings.still)
}
system.addEventListener('change', applyLook)

export function push(page) {
  pages.at(-1)?.el.setAttribute('inert', '')
  side.parentElement.setAttribute('inert', '')
  pages.push(page)
  app.append(page.el)
  title()
  return page
}
/** Leaves the topmost page. A page can ask first by returning false from leave. */
export async function pop(page = pages.at(-1)) {
  if (!page || await page.leave?.() === false) return false
  drop(page)
  return true
}
export function drop(page) {
  const n = pages.indexOf(page)
  if (n < 0) return
  pages.splice(n, 1)
  page.el.remove()
  page.end?.()
  if (pages.length) pages.at(-1).el.removeAttribute('inert')
  else side.parentElement.removeAttribute('inert')
  pages.at(-1)?.back?.()
  title()
}
const title = () => api('window', { do: 'title', title: pages.at(-1)?.title?.() || '' })

let full = false
export function fullscreen(on = !full) {
  if (on === full) return
  full = on
  document.documentElement.classList.toggle('full', on)
  api('window', { do: 'full', on })
}

// ---- The sidebar ----
const places = [['all', 'images', 'all'], ['photos', 'image', 'photos'], ['videos', 'film', 'videos'], ['favourites', 'heart', 'favourites'], ['recent', 'clock', 'recent']]
export let place = { kind: 'all' }
const same = (a, b) => a.kind === b.kind && a.id === b.id && a.name === b.name && a.path === b.path

export function go(to) {
  place = to
  library.show(to)
  drawSide()
}
function drawSide() {
  const row = (to, ic, text, more = {}) => h('button.place', { 'aria-current': same(place, to) ? 'page' : undefined, onclick: () => go(to), title: more.title, oncontextmenu: more.menu && (e => { e.preventDefault(); more.menu(e) }) }, icon(ic, 18), h('span', text), more.n !== undefined && h('small', more.n))
  const head = (text, tip, work) => h('div.head', h('span', text), work && button('plus', tip, work, { only: true, cls: 'tiny' }))
  const { own, folders } = lib
  const tools = [['film', 'newFilm', () => openFilm()], ['layout-grid', 'collage', () => import('./collage.js').then(m => m.openCollage([]))], ['layers', 'batch', () => import('./batch.js').then(m => m.openBatch([]))], ['copy', 'twins', () => import('./twins.js').then(m => m.openTwins())]]
  const at = side.scrollTop
  side.replaceChildren(
    h('div.brand', h('img', { src: 'logo.png', alt: '' }), h('b', 'IngUn ', h('i', 'Photos'))),
    ...places.map(([kind, ic, text]) => row({ kind }, ic, t(text))),
    head(t('albums'), t('newAlbum'), safely(async () => { const name = await askText(t('newAlbum'), '', t('create')); if (name) go({ kind: 'album', id: (await note('album-new', [], true, { name })).id }) })),
    ...own.albums.map(a => row({ kind: 'album', id: a.id }, 'book-image', a.name, {
      n: a.items.length, menu: e => menu(e, [
        { ic: 'pencil', text: t('rename'), run: async () => { const name = await askText(t('rename'), a.name); if (name) note('album-name', [], true, { id: a.id, name }) } },
        { ic: 'trash-2', text: t('deleteAlbum'), danger: true, run: async () => { if (await ask(t('deleteAlbumAsk', a.name), t('deleteAlbumText'), t('delete'), true)) { await note('album-delete', [], true, { id: a.id }); if (place.id === a.id) go({ kind: 'all' }) } } }]),
    })),
    ...Object.keys(own.labels).length ? [head(t('labels')), ...Object.entries(own.labels).map(([name, s]) => row({ kind: 'label', name }, 'tag', name, { n: s.size }))] : [],
    head(t('folders'), t('addFolder'), safely(addFolder)),
    ...folders.map(path => row({ kind: 'folder', path }, 'folder', path.split(/[\\/]/).filter(Boolean).pop() || path, { title: path, menu: e => menu(e, [
      { ic: 'folder-open', text: t('reveal'), run: safely(() => api('open-folder', { path })) },
      { ic: 'x', text: t('removeFolder'), run: safely(() => setFolders(lib.folders.filter(f => f !== path))) }]) })),
    head(t('tools')),
    ...tools.map(([ic, text, run]) => h('button.place', { onclick: run }, icon(ic, 18), h('span', t(text)))),
    h('div.grow'),
    own.hidden.size ? row({ kind: 'hidden' }, 'eye-off', t('hidden'), { n: own.hidden.size }) : '',
    updateSpot,
    h('button.place', { onclick: () => settingsPage() }, icon('settings', 18), h('span', t('settings'))))
  side.scrollTop = at
}
export async function setFolders(folders) {
  lib.folders = await api('folders', { folders })
  if (place.kind === 'folder' && !lib.folders.includes(place.path)) place = { kind: 'all' }
  await reload()
}
export async function addFolder() {
  const f = await api('choose', { kind: 'folder', title: t('addFolder'), folder: state.start.pictures })
  if (f) await setFolders([...lib.folders, f])
}
export async function openFilm(items = [], project) { (await import('./film.js')).openFilm(items, project) }
export async function openPhoto(item, done) { (await import('./photo.js')).openPhoto(item, done) }

/** Draws everything anew, after the language changed. */
export function redraw() {
  drawSide()
  library.draw()
}

// ---- From outside ----
async function given(g) {
  if (!g) return
  const items = g.items.map(r => { const i = fromRow(r); return lib.by.get(i.path) || i })
  while (pages.length) if (!await pop()) return
  if (g.show) {
    const film = /\.ingunfilm$/i.test(g.show)
    if (film) return openFilm([], g.show)
    const at = items.findIndex(i => i.path === g.show)
    if (at >= 0) openViewer(items, at)
  } else if (g.folder) go({ kind: 'outside', path: g.folder, items })
}
function dropped(paths) {
  const top = pages.at(-1)
  if (top?.drop) return top.drop(paths)
  api('given', { paths }).then(given)
}

addEventListener('keydown', e => {
  if (isOpen()) return
  const k = press(e), top = pages.at(-1)
  if (typing(e) && k !== 'Escape') return
  if (typing(e)) return e.target.blur()
  if (k === 'F11' || (k === 'Ctrl+Alt+F')) { e.preventDefault(); return fullscreen() }
  if (e.target.type === 'range' && /Arrow|Home|End|Page/.test(e.key)) return
  if (k === 'Space' && e.target.tagName === 'BUTTON' && !top?.space) return
  if ((top || library).keys?.(k, e)) e.preventDefault()
  else if (k === 'Escape' && full) fullscreen(false)
  else if (k === 'Escape' && top) pop()
  else if (/^(F5|Ctrl\+(R|Shift\+R|P|S|F|G|U|J|O))$/.test(k)) e.preventDefault()
})
addEventListener('contextmenu', e => { if (!typing(e)) e.preventDefault() })
addEventListener('error', e => api('log', { text: `${e.message} ${e.filename}:${e.lineno}` }))
addEventListener('unhandledrejection', e => api('log', { text: String(e.reason?.stack || e.reason) }))
addEventListener('dragover', e => e.preventDefault())
addEventListener('drop', e => e.preventDefault())
/** The person closed the window. */
window.closing = async () => {
  if (isOpen() && document.querySelector('.dialog.busy')) return
  while (pages.length) if (!await pop()) return
  clearTimeout(0)
  await api('settings', state.settings)
  api('window', { do: 'close' })
}

async function start() {
  const s = state.start = await api('start')
  state.settings = s.settings || {}
  applyLook()
  await setLanguage(state.settings.language)
  put(s.library)
  library = new Library()
  side = h('nav.side', { 'aria-label': t('places') })
  const edge = h('div.edge', { onpointerdown: e => { const x = e.clientX, w = side.offsetWidth; drag(e, m => app.style.setProperty('--side', clamp(w + m.clientX - x, 170, 380) + 'px'), () => saveSettings({ side: side.offsetWidth })) } })
  if (state.settings.side) app.style.setProperty('--side', state.settings.side + 'px')
  app.append(h('div.home', side, edge, library.el))
  go(place)
  window.ipc?.postMessage('ready')
  listen()
  on('library', reload)
  on('items', () => { forgetWords(); drawSide(); library.refresh() })
  on('own', () => { drawSide(); library.refresh() })
  on('focus', () => { api('scan'); api('companions').then(c => { s.companions = c }) })
  on('given', given)
  on('dropped', dropped)
  on('drag', on => document.documentElement.classList.toggle('drag', on))
  startCloudShare()
  if (!s.engine) toast(t('noEngine'), null, null, 0)
  if (s.given) given(s.given)
  lookForUpdate()
}
start()
