// The small tools that all pages share: asking the program, building elements, texts, dialogs and menus.
import icons from './icons.js'
import { base } from './text.js'

export const state = { settings: {}, start: null }
export const mac = /Mac/.test(navigator.platform)

// ---- The program ----
/** Calls have an address of their own, so that they never wait for thumbnails. */
const calls = () => state.start?.calls || ''
export async function api(name, body) {
  const r = await fetch(calls() + 'api/' + name, { method: 'POST', body: body === undefined ? '' : JSON.stringify(body) })
  const text = await r.text()
  if (!r.ok) throw new Error(text)
  return JSON.parse(text)
}
export async function send(address, data) {
  const r = await fetch(calls() + address, { method: 'POST', body: data })
  const text = await r.text()
  if (!r.ok) throw new Error(text)
  return JSON.parse(text)
}
const q = encodeURIComponent
let door = 0
export const url = {
  thumb: (i, big) => /\.svg$/i.test(i.path) ? url.file(i.path) : `thumb?p=${q(i.path)}&m=${i.modified}${big ? '&s=640' : ''}`,
  view: (path, m = '') => `view?p=${q(path)}&m=${m}`,
  file: path => `file?p=${q(path)}`,
  /** For videos and sounds. Each comes from the next address, because a web engine only opens a few connections to one. */
  media: path => url.next(url.file(path)),
  next: address => state.start.doors[door++ % state.start.doors.length] + address,
  still: (path, t) => `still?p=${q(path)}&t=${t}`,
  strip: (path, n, d) => `strip?p=${q(path)}&n=${n}&d=${d}`,
  peaks: path => `peaks?p=${q(path)}`,
}
const heard = {}
export const on = (kind, work) => { (heard[kind] ||= new Set()).add(work); return () => heard[kind].delete(work) }
export const emit = (kind, value) => heard[kind]?.forEach(w => w(value))
export function listen() {
  const source = new EventSource('events')
  source.onmessage = e => { const m = JSON.parse(e.data); emit(m.kind, m.value) }
}
let saving
export function saveSettings(change) {
  Object.assign(state.settings, change)
  clearTimeout(saving)
  saving = setTimeout(() => api('settings', state.settings), 300)
}

// ---- Elements ----
/** h('div.card.wide', {onclick, title}, child, ...) */
export function h(name, ...rest) {
  const [tag, ...classes] = name.split('.')
  const e = document.createElement(tag || 'div')
  if (classes.length) e.className = classes.join(' ')
  const about = rest[0] && typeof rest[0] === 'object' && !(rest[0] instanceof Node) && !Array.isArray(rest[0]) ? rest.shift() : {}
  for (const [k, v] of Object.entries(about)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k === 'style' && typeof v === 'object') for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b)
    else if (k in e && k !== 'list' && k !== 'style' && !k.includes('-')) e[k] = v
    else e.setAttribute(k, v === true ? '' : v)
  }
  e.append(...rest.flat(3).filter(c => c !== null && c !== undefined && c !== false))
  return e
}
export function icon(name, size = 20) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v)
  if (!icons[name]) console.error('no icon', name)
  s.innerHTML = icons[name] || ''
  return s
}
/** A button. With only an icon, the text becomes its tip and its name for screen readers. */
export function button(ic, text, onclick, { cls = '', key, only, ...more } = {}) {
  const tip = key ? `${text} (${keyName(key)})` : text
  return h('button' + (cls && '.' + cls.split(' ').join('.')) + (only ? '.only' : ''), { onclick, title: only || key ? tip : undefined, 'aria-label': only ? text : undefined, ...more }, ic && icon(ic), !only && h('span', text))
}
export const keyName = k => mac ? k.replace('Ctrl+', '⌘').replace('Shift+', '⇧').replace('Alt+', '⌥').replace('Delete', '⌫') : k

// ---- Texts ----
export const languages = { en: 'English', th: 'ไทย', zh: '简体中文', ja: '日本語', ko: '한국어', vi: 'Tiếng Việt', id: 'Bahasa Indonesia', de: 'Deutsch', fr: 'Français', es: 'Español', pt: 'Português', ru: 'Русский' }
let words = {}
export let lang = 'en'
export async function setLanguage(wish) {
  const system = [state.start?.language, ...navigator.languages].map(l => (l || '').slice(0, 2).toLowerCase()).map(l => l === 'in' ? 'id' : l)
  lang = languages[wish] ? wish : system.find(l => languages[l]) || 'en'
  words = lang === 'en' || lang === 'th' ? {} : (await import(`../lang/${lang}.js`)).default
  document.documentElement.lang = lang
}
export function t(key, ...args) {
  let s = words[key] ?? base[key]?.[lang === 'th' ? 1 : 0] ?? key
  args.forEach((a, i) => { s = s.replaceAll(`{${i}}`, a) })
  return s
}
export const number = n => n.toLocaleString(lang)
export function bytes(n) {
  for (const u of ['B', 'KB', 'MB', 'GB']) {
    if (n < 1000 || u === 'GB') return `${n < 10 && u !== 'B' ? n.toFixed(1) : Math.round(n)} ${u}`
    n /= 1024
  }
}
export function clock(s, tenths) {
  s = Math.max(0, s)
  if (tenths) s = Math.floor(s * 10 + 1e-6) / 10
  const two = n => String(Math.floor(n)).padStart(2, '0')
  return `${s >= 3600 ? Math.floor(s / 3600) + ':' + two(s % 3600 / 60) : Math.floor(s / 60)}:${two(s % 60)}${tenths ? '.' + Math.floor(s * 10 % 10 + 1e-6) : ''}`
}
export const nameOf = path => path.split(/[\\/]/).pop()
export const folderOf = path => path.replace(/[\\/][^\\/]*$/, '')
export const stemOf = path => nameOf(path).replace(/\.[^.]*$/, '')
export const endOf = path => (/\.([^.\\/]+)$/.exec(path)?.[1] || '').toLowerCase()
export const join = (folder, name) => folder + (folder.includes('\\') ? '\\' : '/') + name
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
export const copy = v => JSON.parse(JSON.stringify(v))

// ---- Messages, dialogs and menus ----
export function toast(text, action, work, stay = 5000) {
  const e = h('div.toast', h('span', text), action && h('button', { onclick: () => { e.remove(); work() } }, action))
  document.getElementById('toasts').append(e)
  if (stay) setTimeout(() => e.remove(), stay)
  return { set: s => { e.firstChild.textContent = s }, close: () => e.remove() }
}
export const failed = e => { console.error(e); toast(t('failed', e.message || e)) }
/** Runs something and shows what went wrong. */
export const safely = work => async (...a) => { try { return await work(...a) } catch (e) { failed(e) } }

const over = () => document.getElementById('over')
export const isOpen = () => over().childElementCount > 0
/** Shows a dialog. `make(close)` gives its content. The promise ends with what close was given. */
export function dialog(make, { cls = '', lock } = {}) {
  return new Promise(done => {
    const before = document.activeElement
    const close = v => { back.remove(); removeEventListener('keydown', keys, true); before?.focus?.(); done(v) }
    const keys = e => {
      if (back !== over().lastElementChild) return
      if (e.key === 'Escape' && !lock) { e.stopPropagation(); e.preventDefault(); close() }
      if (e.key === 'Tab') {
        const all = [...box.querySelectorAll('button,input,select,textarea,a[href]')].filter(x => !x.disabled && x.offsetParent)
        const [first, last] = [all[0], all.at(-1)]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus() } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus() }
      }
      if (!box.contains(e.target) && e.key !== 'Escape') e.stopPropagation()
    }
    const box = h('div.dialog' + (cls && '.' + cls), { role: 'dialog', 'aria-modal': 'true' })
    const back = h('div.back', { onpointerdown: e => { if (e.target === back && !lock) close() } }, box)
    box.append(...[make(close, box)].flat().filter(Boolean))
    over().append(back)
    addEventListener('keydown', keys, true)
    ;(box.querySelector('[autofocus]') || box.querySelector('input,.main') || box.querySelector('button'))?.focus()
  })
}
export const ask = (title, text, yes, danger) => dialog(close => [
  h('h2', title), text && h('p', text),
  h('div.row.end', h('button', { onclick: () => close(false) }, t('cancel')), h('button.' + (danger ? 'danger' : 'main'), { autofocus: true, onclick: () => close(true) }, yes)),
])
export const askText = (title, value = '', yes = t('ok'), select) => dialog((close, box) => {
  const input = h('input', { value, autofocus: true, maxLength: 200, onkeydown: e => { if (e.key === 'Enter' && input.value.trim()) close(input.value.trim()) } })
  setTimeout(() => input.setSelectionRange(0, select ?? value.length))
  return [h('h2', title), input, h('div.row.end', h('button', { onclick: () => close() }, t('cancel')), h('button.main', { onclick: () => input.value.trim() && close(input.value.trim()) }, yes))]
})
/** A menu at a place: [{ic, text, key, run, off, sep, danger, on}] */
export function menu(at, items) {
  const close = () => { back.remove(); removeEventListener('keydown', keys, true) }
  const list = h('div.menu', { role: 'menu' }, items.filter(Boolean).map(i => i.sep ? h('hr') : h('button' + (i.danger ? '.red' : ''), { role: 'menuitem', disabled: i.off, onclick: () => { close(); i.run() } },
    i.color ? h('i.dot', { style: { background: i.color } }) : i.ic ? icon(i.ic, 18) : h('i'), h('span', i.text), i.on ? icon('check', 16) : i.key && h('kbd', keyName(i.key)))))
  const keys = e => {
    const all = [...list.querySelectorAll('button:not(:disabled)')], n = all.indexOf(document.activeElement)
    if (e.key === 'ArrowDown') all[(n + 1) % all.length].focus()
    else if (e.key === 'ArrowUp') all[(n - 1 + all.length) % all.length].focus()
    else if (e.key === 'Escape' || e.key === 'Tab') close()
    else if (e.key !== 'Enter' && e.key !== ' ') return
    else return
    e.preventDefault(); e.stopPropagation()
  }
  const back = h('div.back.clear', { onpointerdown: e => { if (e.target === back) close() }, oncontextmenu: e => { e.preventDefault(); if (e.target === back) close() } }, list)
  over().append(back)
  const box = at instanceof Element ? at.getBoundingClientRect() : { left: at.clientX, right: at.clientX, bottom: at.clientY, top: at.clientY }
  const { offsetWidth: w, offsetHeight: g } = list
  list.style.left = clamp(box.left, 8, innerWidth - w - 8) + 'px'
  list.style.top = (box.bottom + g + 8 > innerHeight && box.top - g > 8 ? box.top - g - 4 : clamp(box.bottom + 4, 8, Math.max(8, innerHeight - g - 8))) + 'px'
  addEventListener('keydown', keys, true)
  list.querySelector('button:not(:disabled)')?.focus()
}

// ---- Controls ----
/** A slider with its number. A double click on the name goes back to the usual value. */
export function slider(name, value, { min = -100, max = 100, step = 1, usual = 0, show = v => v, input, change, track } = {}) {
  const number = h('output', show(value))
  const range = h('input', { type: 'range', min, max, step, 'aria-label': name })
  range.value = value
  if (track) range.style.setProperty('--track', track)
  const paint = () => {
    number.textContent = show(+range.value)
    const at = v => (v - min) / (max - min) * 100
    const a = at(usual), b = at(+range.value)
    range.style.setProperty('--a', Math.min(a, b) + '%')
    range.style.setProperty('--b', Math.max(a, b) + '%')
  }
  range.addEventListener('input', () => { paint(); input?.(+range.value) })
  range.addEventListener('change', () => change?.(+range.value))
  const reset = () => { if (+range.value === usual) return; range.value = usual; paint(); input?.(usual); change?.(usual) }
  paint()
  const e = h('label.slider', { ondblclick: reset }, h('span', name), number, range)
  e.set = v => { range.value = v; paint() }
  return e
}
export function choice(options, value, change, cls = '') {
  const box = h('div.seg' + (cls && '.' + cls), { role: 'radiogroup' })
  for (const [v, text, ic] of options) {
    const b = h('button', { role: 'radio', 'aria-checked': String(v === value), title: ic ? text : undefined, 'aria-label': text, onclick: () => { box.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', String(x === b))); change(v) } }, ic ? icon(ic, 18) : text)
    box.append(b)
  }
  return box
}
export function select(options, value, change, about = {}) {
  const s = h('select', { ...about, onchange: () => change(s.value) }, options.map(([v, text]) => h('option', { value: v, selected: String(v) === String(value) }, text)))
  return s
}
export function toggle(text, value, change, hint) {
  const i = h('input', { type: 'checkbox', checked: !!value, onchange: () => change(i.checked) })
  return h('label.toggle', h('span', text, hint && h('small', hint)), i)
}
export const field = (text, control) => h('div.field', h('span', text), control)
/** Follows the pointer from a press until it is let go. */
export function drag(e, move, end) {
  e.preventDefault()
  const el = e.currentTarget
  el.setPointerCapture?.(e.pointerId)
  const m = x => { if (x.pointerId === e.pointerId) move(x) }
  const u = x => { if (x.pointerId !== e.pointerId) return; el.removeEventListener('pointermove', m); el.removeEventListener('pointerup', u); el.removeEventListener('pointercancel', u); end?.(x) }
  el.addEventListener('pointermove', m); el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u)
}
export const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox'
/** The name of a key press, such as "Ctrl+Shift+Z". The command key counts as Ctrl on a Mac. */
export function press(e) {
  const k = { ' ': 'Space', Backspace: mac ? 'Delete' : 'Backspace' }[e.key] || (e.key.length === 1 ? (/^Key/.test(e.code) ? e.code[3] : e.key.toUpperCase()) : e.key)
  return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey && (k.length > 1 || /[A-Z]/.test(k)) ? 'Shift+' : '') + k
}

// ---- Undo ----
/** Remembers states as text. `get` gives the state now, `set` puts one back. */
export class Past {
  constructor(get, set) { Object.assign(this, { get, set, list: [], at: -1 }); this.keep() }
  keep() {
    const now = JSON.stringify(this.get())
    if (now === this.list[this.at]) return false
    this.list.splice(this.at + 1, Infinity, now)
    if (this.list.length > 200) this.list.shift()
    this.at = this.list.length - 1
    this.change?.()
    return true
  }
  go(by) {
    const next = this.list[this.at + by]
    if (next === undefined) return
    this.at += by
    this.set(JSON.parse(next))
    this.change?.()
  }
  get canUndo() { return this.at > 0 }
  get canRedo() { return this.at < this.list.length - 1 }
}
