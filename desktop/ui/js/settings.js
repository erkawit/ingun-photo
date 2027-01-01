import { api, button, bytes, choice, h, icon, languages, nameOf, safely, saveSettings, select, setLanguage, slider, state, t, toast, toggle, field, dialog } from './core.js'
import { addFolder, applyLook, drop, push, redraw, setFolders } from './app.js'
import { lookForUpdate } from './update.js'
import { lib } from './items.js'
import { cs, setCloudShare } from './cloudshare.js'

export const companions = [['explorer', 'IngUn Explorer', 'folder-open'], ['compress', 'IngUn Compress', 'file-archive'], ['antivirus', 'IngUn Antivirus', 'shield-check'], ['media', 'IngUn Media', 'circle-play']]

export function settingsPage() {
  const body = h('div.settings'), el = h('section.page', h('div.top', button('arrow-left', t('back'), () => drop(page), { only: true, key: 'Escape' }), h('div.name', h('h1', t('settings')))), h('div.scroll', body))
  const page = push({ el, title: () => t('settings') })
  const set = change => { saveSettings(change); applyLook() }
  async function draw() {
    const s = state.settings, size = h('span', '…')
    el.querySelector('h1').textContent = t('settings')
    body.replaceChildren(
      h('h2', t('look')), h('div.card',
        field(t('theme'), choice([['system', t('system'), 'monitor'], ['light', t('light'), 'sun'], ['dark', t('dark'), 'moon']], s.theme || 'system', v => set({ theme: v }))),
        field(t('language'), select([['', t('system')], ...Object.entries(languages)], s.language || '', async v => { set({ language: v }); await setLanguage(v); draw(); redraw() })),
        slider(t('textSize'), s.size || 100, { min: 80, max: 150, step: 5, usual: 100, show: v => v + '%', change: v => set({ size: v }) }),
        toggle(t('noMotion'), s.still, v => set({ still: v }))),
      h('h2', t('folders')), h('div.card', ...lib.folders.map(f => h('div.field', h('span', h('b', nameOf(f) || f), h('small', { style: 'display:block' }, f)), button('x', t('removeFolder'), safely(async () => { await setFolders(lib.folders.filter(x => x !== f)); draw() }), { only: true }))),
        h('div', button('folder-plus', t('addFolder'), safely(async () => { await addFolder(); draw() })))),
      h('p.hint', t('foldersHint')),
      h('h2', t('defaultApp')), h('div.card', h('div.field', h('span', t('defaultText')), button('badge-check', t('makeDefault'), safely(async () => toast(await api('default') ? t('defaultDone') : t('defaultChoose'), null, null, 9000)), { cls: 'main' }))),
      h('h2', t('cloudShare')), h('div.card', toggle(t('csTurnOn'), cs.on, async v => { await setCloudShare(v); draw() }, cs.on && cs.name ? t('csThis', cs.name) : t('csHelp')), h('p.hint', t('csWhere'))),
      h('h2', t('companions')), h('div.card', ...companions.map(([id, name, ic]) => h('div.field', h('span.row', icon(ic), name), state.start.companions.includes(id) ? h('small', t('connected')) : button('external-link', t('get'), () => api('open', { address: `https://github.com/erkawit/ingun-${id}/releases/latest` }))))),
      h('h2', t('saving')), h('div.card',
        toggle(t('keepInfo'), s.keepInfo !== false, v => set({ keepInfo: v }), t('keepInfoHint')), toggle(t('keepPlace'), !!s.keepPlace, v => set({ keepPlace: v }), t('keepPlaceHint')),
        slider(t('quality'), s.quality || 92, { min: 40, max: 100, usual: 92, change: v => set({ quality: v }) })),
      h('h2', t('slides')), h('div.card', slider(t('slideTime'), s.slideTime || 4, { min: 1, max: 20, usual: 4, show: v => t('seconds', v), change: v => set({ slideTime: v }) })),
      h('h2', t('updates')), h('div.card', toggle(t('autoUpdate'), s.updates !== false, v => set({ updates: v })), h('div.field', h('span', t('version', state.start.version)), button('refresh-cw', t('checkNow'), () => lookForUpdate(true)))),
      h('h2', t('storage')), h('div.card', h('div.field', h('span', t('cache'), ' ', size, h('small', { style: 'display:block' }, t('cacheHint'))), button('trash-2', t('clear'), safely(async () => { await api('cache', { clear: true }); draw() })))),
      h('h2', t('about')), h('div.card', h('div.field', h('span', `IngUn Photos ${state.start.version}`), h('div.row', button('keyboard', t('shortcuts'), shortcuts), button('scale', t('licenses'), licenses)))))
    size.textContent = bytes(await api('cache'))
  }
  draw()
}
async function licenses() {
  const text = await (await fetch('licenses.txt')).text()
  dialog(close => [h('h2', t('licenses')), h('pre', { style: 'white-space:pre-wrap;font-size:.86rem;max-height:60vh;overflow:auto;margin:0;user-select:text' }, text), h('div.row.end', h('button.main', { onclick: () => close() }, t('done')))], { cls: 'wide' })
}
function shortcuts() {
  const parts = [['library', [['Ctrl+F', 'search'], ['Ctrl+O', 'open'], ['Ctrl+A', 'chooseAll'], ['Enter', 'open'], ['Ctrl+E', 'edit'], ['F', 'like'], ['1 – 5', 'stars'], ['R', 'turnRight'], ['F2', 'rename'], ['Delete', 'delete'], ['Ctrl+C', 'copyPicture'], ['Ctrl+V', 'paste']]],
    ['viewer', [['← →', 'next'], ['Ctrl++  Ctrl+-', 'zoomIn'], ['Ctrl+1', 'actualSize'], ['F5', 'slides'], ['F11', 'full'], ['I', 'info'], ['Space', 'play'], [',  .', 'frameStep'], ['S', 'snapshot']]],
    ['photoEditor', [['Ctrl+Z', 'undo'], ['Ctrl+Y', 'redo'], ['\\', 'compare'], ['Ctrl+S', 'save'], ['[  ]', 'brushSize'], ['Delete', 'deleteLayer']]],
    ['filmEditor', [['Space', 'play'], ['S', 'splitClip'], ['Delete', 'delete'], ['Ctrl+D', 'duplicate'], ['← →', 'frameStep'], ['Ctrl+S', 'saveProject'], ['Ctrl+E', 'export']]]]
  dialog(close => [h('h2', t('shortcuts')), h('div.grid.two', { style: 'gap:1rem 2rem;max-height:62vh;overflow:auto' }, parts.map(([name, list]) => h('div', h('h3', t(name)), list.map(([k, text]) => h('div.field', { style: 'min-height:1.8rem' }, h('span', t(text)), h('kbd', k)))))), h('div.row.end', h('button.main', { onclick: () => close() }, t('done')))], { cls: 'wide' })
}
