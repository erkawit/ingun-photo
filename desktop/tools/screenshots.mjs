// Takes the pictures in screenshots/, for the website and the manual:
//   INGUN_ENGINE=engine/out/ffmpeg node tools/screenshots.mjs FOLDER
// FOLDER has pictures and videos that may be shown to everyone. Each view comes in light and dark, Thai and English.
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { start } from '../tests/app.mjs'

const out = fileURLToPath(new URL('../screenshots/', import.meta.url))
mkdirSync(out, { recursive: true })
const words = { th: { text: 'เช้าวันใหม่' }, en: { text: 'A new morning' } }

async function run(theme, language) {
  const a = await start({ pictures: process.argv[2], settings: { theme, language }, size: [1360, 850], scale: 2 }), p = a.page
  const shot = async name => { await p.waitForTimeout(900); await p.screenshot({ path: `${out}${name}-${theme}-${language}.jpg`, type: 'jpeg', quality: 86 }) }
  const tool = (n, page = '.editor') => p.click(`${page} .rail button >> nth=${n - 1}`)
  const slide = (n, v) => p.evaluate(([n, v]) => { const e = document.querySelectorAll('.panel input[type=range]')[n]; e.value = v; for (const k of ['input', 'change']) e.dispatchEvent(new Event(k, { bubbles: true })) }, [n, v])
  const items = names => p.evaluate(async names => { const { lib } = await import('./js/items.js'); globalThis.wanted = names.map(n => [...lib.by.values()].find(i => i.path.endsWith(n))) }, names)
  await p.waitForTimeout(3500); await p.mouse.move(700, 20); await shot('library')
  await items(['Lake at dusk.jpg', 'Pine ridge.jpg', 'Cat.jpg']); await p.evaluate(async () => (await import('./js/viewer.js')).openViewer(wanted, 0)); await p.waitForTimeout(600); await shot('viewer')
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400); await p.keyboard.press('Control+e'); await p.waitForSelector('.rail button')
  await tool(2); await slide(0, 14); await slide(1, 22); await slide(6, 18); await shot('photo-adjust')
  await tool(3); await p.waitForTimeout(1800); await shot('photo-filters')
  await tool(8); await p.click('.panel button >> nth=0'); await p.fill('.panel textarea', words[language].text); await shot('photo-text')
  await a.api('settings', { ...await p.evaluate(async () => (await import('./js/core.js')).state.settings) })
  await p.reload(); await p.waitForSelector('.side'); await p.waitForTimeout(800)
  await items(['Lake walk.mp4', 'Pine ridge.jpg', 'Ridge flight.mp4', 'Cat.jpg']); await p.evaluate(async () => (await import('./js/app.js')).openFilm(wanted))
  await p.waitForSelector('.clip.main >> nth=3'); await tool(2, '.filming'); await p.click('.panel button >> nth=0'); await p.fill('.panel textarea', words[language].text)
  // To where the words have faded in.
  await p.evaluate(() => document.activeElement.blur())
  for (let i = 0; i < 40; i++) await p.keyboard.press('ArrowRight')
  await p.waitForTimeout(3000); await shot('film')
  await p.reload(); await p.waitForSelector('.side'); await p.waitForTimeout(800)
  await items(['Lake at dusk.jpg', 'Cat.jpg', 'Coffee.jpg', 'Mist.jpg', 'Warm valley.jpg']); await p.evaluate(async () => (await import('./js/collage.js')).openCollage(wanted))
  await p.waitForSelector('.plans'); await p.click('.plans button >> nth=2'); await p.waitForTimeout(800); await shot('collage')
  console.log(theme, language, a.errors.slice(0, 3))
  await a.stop()
}
for (const language of ['th', 'en']) await Promise.all(['light', 'dark'].map(theme => run(theme, language)))
