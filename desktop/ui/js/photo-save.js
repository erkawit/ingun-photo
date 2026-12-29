// Pictures on their way to a file or to the clipboard.
import { api, button, choice, dialog, endOf, field, folderOf, h as el, join, select, send, slider, state, stemOf, t, toggle, url, saveSettings, failed } from './core.js'

export const formats = [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP'], ['tiff', 'TIFF'], ['bmp', 'BMP'], ['pdf', 'PDF'], ['ico', 'ICO']]
export const canWrite = end => ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'tif', 'tiff', 'bmp'].includes(end)

export const pixels = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data
/** Writes a canvas to a file. The kind of file follows from the name. */
export function writeCanvas(canvas, path, { quality, source = '', replace = false, recipe = null, keepInfo = state.settings.keepInfo !== false, keepPlace = !!state.settings.keepPlace } = {}) {
  const q = { path, w: canvas.width, h: canvas.height, quality: quality ?? state.settings.quality ?? 92, source, keep_info: keepInfo, keep_place: keepPlace, replace, recipe }
  return send('save?q=' + encodeURIComponent(JSON.stringify(q)), pixels(canvas))
}
export async function canvasOf(address) {
  const i = new Image()
  i.src = address
  await i.decode()
  const c = document.createElement('canvas')
  c.width = i.naturalWidth; c.height = i.naturalHeight
  c.getContext('2d').drawImage(i, 0, 0)
  return c
}
export const saveBlobPicture = async (address, path) => writeCanvas(await canvasOf(address), path)
export const copyCanvas = c => send(`copy?w=${c.width}&h=${c.height}`, pixels(c))
export const copyPicture = async item => copyCanvas(await canvasOf(url.view(item.path, item.modified)))

/** Scales in halves, so that fine lines do not flicker away. */
export function resized(canvas, w, h) {
  let from = canvas
  while (from.width > w * 2 && from.height > h * 2) { const c = document.createElement('canvas'); c.width = Math.max(w, from.width >> 1); c.height = Math.max(h, from.height >> 1); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(from, 0, 0, c.width, c.height); from = c }
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const x = c.getContext('2d')
  x.imageSmoothingQuality = 'high'
  x.drawImage(from, 0, 0, w, h)
  return c
}

/** Asks for name, kind, size and quality. `make()` gives the finished canvas in full size. */
export function saveAs(path, [w, h], make, { alpha, recipe, source } = {}) {
  const s = state.settings
  let end = alpha ? 'png' : s.saveEnd || (canWrite(endOf(path)) ? endOf(path).replace('jpeg', 'jpg').replace('jfif', 'jpg') : 'jpg'), quality = s.quality || 92, scale = 100, folder = folderOf(path), info = s.keepInfo !== false
  return dialog((close, box) => {
    const name = el('input', { value: stemOf(path) + (path === source ? ' ' + t('editedName') : ''), maxLength: 180, autofocus: true }), wide = el('input', { type: 'number', min: 1, max: 16384, value: w }), high = el('input', { type: 'number', min: 1, max: 16384, value: h }), where = el('small', folder)
    {
      const q = slider(t('quality'), quality, { min: 10, max: 100, usual: 92, change: v => { quality = v } })
      const fit = () => { q.hidden = !['jpg', 'webp', 'pdf'].includes(end) }
      const sizes = () => { wide.value = Math.max(1, Math.round(w * scale / 100)); high.value = Math.max(1, Math.round(h * scale / 100)) }
      wide.oninput = () => { scale = wide.value / w * 100; high.value = Math.max(1, Math.round(h * scale / 100)) }
      high.oninput = () => { scale = high.value / h * 100; wide.value = Math.max(1, Math.round(w * scale / 100)) }
      const go = button('save', t('save'), async () => {
        if (!name.value.trim() || !(wide.value >= 1) || !(high.value >= 1)) return
        go.disabled = true
        box.classList.add('busy')
        try {
          let c = await make()
          // A frame around the picture counts too.
          const nw = Math.max(1, Math.round(c.width * wide.value / w)), nh = Math.max(1, Math.round(c.height * high.value / h))
          if (nw !== c.width || nh !== c.height) c = resized(c, nw, nh)
          saveSettings({ saveEnd: end })
          close(await writeCanvas(c, join(folder, name.value.trim().replace(/[\\/:*?"<>|]/g, '-') + '.' + end), { quality, source, recipe, keepInfo: info }))
        } catch (e) { box.classList.remove('busy'); go.disabled = false; failed(e) }
      }, { cls: 'main' })
      fit()
      return [el('h2', t('saveCopy')), field(t('name'), name), field(t('format'), select(formats, end, v => { end = v; fit() })), q,
        field(t('pictureSize'), el('div.row', wide, '×', high)), choice([[100, '100%'], [75, '75%'], [50, '50%'], [25, '25%']], 100, v => { scale = v; sizes() }),
        source && toggle(t('keepInfo'), info, v => { info = v }),
        el('div.field', el('span', t('folder'), el('br'), where), button('folder-open', t('change'), async () => { const f = await api('choose', { kind: 'folder', folder }); if (f) { folder = f; where.textContent = f } })),
        el('div.row.end', el('button', { onclick: () => close() }, t('cancel')), go)]
    }
  })
}
