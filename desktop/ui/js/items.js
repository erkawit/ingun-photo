// What the library holds, as the page knows it.
import { api, emit, nameOf, folderOf, endOf } from './core.js'

export const lib = { items: [], by: new Map(), folders: [], own: { favourites: new Set(), hidden: new Set(), labels: {}, stars: {}, albums: [] } }

export const fromRow = ([path, size, modified, taken, w, h, camera, place, seconds]) => ({ path, size, modified, taken, w, h, camera, place, seconds, video: seconds > 0, time: taken || localTime(modified) })
// Cameras note the time without a zone. Times of files are shifted to match, so both sort together and are read as UTC.
const localTime = ms => ms - new Date(ms).getTimezoneOffset() * 60000

export function put(all) {
  lib.items = all.items.map(fromRow).sort((a, b) => b.time - a.time || (a.path < b.path ? 1 : -1))
  lib.by = new Map(lib.items.map(i => [i.path, i]))
  lib.folders = all.folders
  putOwn(all.own)
}
function putOwn(own) {
  lib.own = {
    favourites: new Set(own.favourites), hidden: new Set(own.hidden), stars: own.stars, albums: own.albums,
    labels: Object.fromEntries(Object.entries(own.labels).map(([k, v]) => [k, new Set(v)])),
  }
}
export async function reload() { put(await api('library')); emit('items') }

export async function note(what, paths, on, more = {}) {
  const r = await api('note', { what, paths, on, ...more })
  const o = lib.own
  const set = s => paths.forEach(p => on ? s.add(p) : s.delete(p))
  if (what === 'favourite') set(o.favourites)
  else if (what === 'hidden') set(o.hidden)
  else if (what === 'label') { set(o.labels[more.name] ||= new Set()); if (!o.labels[more.name].size) delete o.labels[more.name] }
  else if (what === 'stars') paths.forEach(p => { if (more.stars) o.stars[p] = more.stars; else delete o.stars[p] })
  else if (what === 'album-new') o.albums.push({ id: r.id, name: more.name, items: paths })
  else if (what === 'album-name') o.albums.find(a => a.id === more.id).name = more.name
  else if (what === 'album-delete') o.albums = o.albums.filter(a => a.id !== more.id)
  else if (what === 'album-items') { const a = o.albums.find(a => a.id === more.id); a.items = a.items.filter(i => !paths.includes(i)); if (on) a.items.push(...paths) }
  emit('own')
  return r
}

const date = new Map()
function words(i) {
  let d = date.get(i.path)
  if (!d) {
    const t = new Date(i.time)
    d = `${nameOf(i.path)} ${nameOf(folderOf(i.path))} ${i.camera} ${t.getUTCFullYear()} ${t.getUTCFullYear() + 543} ${t.toISOString().slice(0, 10)} ${t.toLocaleDateString(document.documentElement.lang, { month: 'long', timeZone: 'UTC' })} ${endOf(i.path)}`.toLowerCase()
    date.set(i.path, d)
  }
  return d
}
/** Every word has to be somewhere: in the name, folder, camera, date, ending or labels. */
export function matches(i, text) {
  const have = words(i)
  return text.toLowerCase().split(/\s+/).filter(Boolean).every(w => have.includes(w) || Object.entries(lib.own.labels).some(([l, s]) => l.toLowerCase().includes(w) && s.has(i.path)))
}
export const forgetWords = () => date.clear()

/** The items of one place in the sidebar. */
export function itemsOf(place) {
  const { own, items, by } = lib
  const seen = items.filter(i => !own.hidden.has(i.path))
  if (place.kind === 'album') return (own.albums.find(a => a.id === place.id)?.items || []).map(p => by.get(p)).filter(Boolean)
  if (place.kind === 'label') return seen.filter(i => own.labels[place.name]?.has(i.path))
  if (place.kind === 'folder') return seen.filter(i => folderOf(i.path) === place.path || i.path.startsWith(place.path + '/') || i.path.startsWith(place.path + '\\'))
  if (place.kind === 'outside') return place.items
  return {
    all: seen, photos: seen.filter(i => !i.video), videos: seen.filter(i => i.video), favourites: seen.filter(i => own.favourites.has(i.path)),
    hidden: items.filter(i => own.hidden.has(i.path)), recent: [...seen].sort((a, b) => b.modified - a.modified).slice(0, 200),
  }[place.kind] || seen
}
