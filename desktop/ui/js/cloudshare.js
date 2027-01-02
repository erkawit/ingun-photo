// CloudShare: send photos and videos to devices nearby, and take in what they send. The program does the work
// (src/cloudshare); this page asks, shows the check code and tells how it went.
import { api, button, bytes, dialog, h, icon, nameOf, number, on, safely, t, toast } from './core.js'

/** What the program last told about CloudShare. */
export const cs = { n: 0, on: false, name: '', devices: [], offer: null, sending: null, incoming: null }
const watchers = new Set()

function update(v) {
  // The answer to a call can come after newer news.
  if (!v || v.n < cs.n) return
  Object.assign(cs, v)
  watchers.forEach(w => w())
  askAboutOffer()
  showIncoming()
}

export function startCloudShare() {
  on('cloudshare', update)
  on('cloudshare-done', d => {
    if (d.complete) toast(t('csReceived', number(d.count), d.from, nameOf(d.folder)), d.count ? t('reveal') : null, () => api('reveal', { path: d.saved[0] }), 9000)
    else toast(t('csFailed', d.from), null, null, 9000)
  })
  on('cloudshare-sent', r => {
    const text = { sent: t('csSent', number(r.count), r.to), declined: t('csDeclined', r.to), unreachable: t('csUnreachable', r.to), failed: t('csSendFailed', r.to) }[r.result]
    if (text) toast(text, null, null, 9000)
  })
  api('cloudshare', { do: 'state' }).then(update)
}

export const setCloudShare = safely(async yes => update(await api('cloudshare', { do: yes ? 'on' : 'off' })))

const code = c => h('div.code', { 'aria-label': c }, [...(c || '····')].map(d => h('span', d)))
const kind = os => ({ android: 'smartphone', ios: 'smartphone', macos: 'laptop' })[os] || 'monitor'

/** Someone nearby wants to send files here. */
let asking = null
function askAboutOffer() {
  const o = cs.offer
  if (asking && asking.id !== o?.id) { asking.close(); asking = null }
  if (!o || asking) return
  const answer = yes => safely(async () => { asking?.close(); asking = null; update(await api('cloudshare', { do: 'answer', id: o.id, yes })) })
  asking = { id: o.id }
  dialog(close => {
    if (asking?.id === o.id) asking.close = close
    return [h('h2', t('csOffer', o.from, number(o.count))),
      h('p', o.first, ' · ', bytes(o.bytes)),
      code(o.code), h('p.hint', t('csCode')),
      h('div.row.end', h('button', { onclick: answer(false) }, t('csDecline')), h('button.main', { onclick: answer(true) }, t('csAccept')))]
  }, { lock: true }).then(() => { if (asking?.id === o.id) answer(false)() })
}

let arriving = null
function showIncoming() {
  const i = cs.incoming
  if (!i) { arriving?.close(); arriving = null; return }
  const text = t('csReceiving', i.from) + ' · ' + bytes(i.done)
  if (arriving) arriving.set(text)
  else arriving = toast(text, null, null, 0)
}

/** Chooses a device and sends the files to it. */
export function sendWith(items) {
  const paths = items.map(i => i.path)
  let started = false
  let draw
  dialog((close, box) => {
    draw = () => {
      const s = cs.sending
      if (started && !s) return close()
      if (!cs.on) {
        return box.replaceChildren(h('h2', t('csSend')), h('p', t('csHelp')),
          h('div.row.end', h('button', { onclick: () => close() }, t('cancel')), button('radio', t('csTurnOn'), () => setCloudShare(true), { cls: 'main' })))
      }
      if (s) {
        started = true
        const waiting = s.step === 'asking'
        return box.replaceChildren(h('h2', waiting ? t('csWaiting', s.to) : t('csSending', s.to)),
          ...(waiting ? [code(s.code), h('p.hint', t('csCode'))] : [h('progress', { max: s.total || 1, value: s.done }), h('p.hint', bytes(s.done), ' / ', bytes(s.total))]),
          h('div.row.end', h('button', { onclick: safely(() => api('cloudshare', { do: 'cancel' })) }, t('cancel'))))
      }
      const pick = id => safely(async () => { started = true; update(await api('cloudshare', { do: 'send', to: id, paths })) })
      box.replaceChildren(h('h2', t('csChoose', number(paths.length))),
        cs.devices.length
          ? h('div.list', cs.devices.map(d => h('button.place', { onclick: pick(d.id) }, icon(kind(d.os), 18), h('span', d.name))))
          : h('p.hint', icon('radio', 16), ' ', t('csLooking')),
        h('p.hint', t('csHelp')),
        h('div.row.end', h('button', { onclick: () => close() }, t('cancel'))))
    }
    watchers.add(draw)
    setTimeout(draw)
    return []
  }).then(() => watchers.delete(draw))
}
