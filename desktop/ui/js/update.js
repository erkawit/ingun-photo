// Tells about a new version, fetches it and has it put in place.
import { api, button, bytes, dialog, failed, h, icon, lang, on, saveSettings, state, t, toast } from './core.js'

export const updateSpot = h('button.place.new', { hidden: true, onclick: () => offer() }, icon('circle-arrow-up', 18), h('span'))
let found

/** Looks once a day, or when the person asks. */
export async function lookForUpdate(asked) {
  const s = state.settings
  if (!asked && (s.updates === false || Date.now() - (s.looked || 0) < 864e5 / 2)) return
  try {
    found = await api('update-look')
    saveSettings({ looked: Date.now() })
    updateSpot.hidden = !found.new
    if (found.new) { updateSpot.lastChild.textContent = t('newVersion', found.version); if (asked) offer(); else if (s.skipped !== found.version) toast(t('newVersion', found.version), t('show'), offer, 12000) }
    else if (asked) toast(t('newest', state.start.version))
  } catch (e) { if (asked) toast(e.message === 'offline' ? t('offline') : t('failed', e.message)) }
}
function offer() {
  dialog(close => {
    const bar = h('progress', { max: 1, value: 0, hidden: true }), text = h('small'), notes = found.notes[lang] || found.notes.en || []
    const later = h('button', { onclick: () => { api('update-stop'); saveSettings({ skipped: found.version }); close() } }, t('later'))
    const go = button('download', t('updateNow'), async () => {
      go.disabled = true; bar.hidden = false
      const off = on('update', u => { bar.value = u.done / u.all; text.textContent = `${bytes(u.done)} / ${bytes(u.all)}` })
      try {
        await api('update-load')
        text.textContent = t('installing')
        if (!await api('update-install')) { close(); toast(t('unpackNew')) }
      } catch (e) { if (e.message !== 'stopped') { close(); e.message === 'offline' ? toast(t('offline')) : failed(e) } } finally { off() }
    }, { cls: 'main' })
    return [h('h2', t('newVersion', found.version)), h('ul.notes', notes.map(n => h('li', n))), found.size ? h('small', bytes(found.size)) : h('p', t('noFile')), bar, text, h('div.row.end', later, found.size ? go : button('external-link', t('download'), () => api('open', { address: found.page }), { cls: 'main' }))]
  }, { lock: false })
}
