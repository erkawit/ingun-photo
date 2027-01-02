// Uses the app as a person does, in a browser: node tests/ui.mjs [part ...]
// Needs a program built with `--features testing`, the video engine as INGUN_ENGINE, and Playwright. PLAYWRIGHT, CHROMIUM
// and APP can name other ones. Every part has an app and folders of its own, so two of them run at the same time.
import { deepStrictEqual } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { start } from './app.mjs'

const engine = process.env.INGUN_ENGINE = resolve(process.env.INGUN_ENGINE || 'engine/out/ffmpeg' + (process.platform === 'win32' ? '.exe' : ''))
const work = mkdtempSync(join(tmpdir(), 'ingun-photos-ui-')), pictures = join(work, 'pictures'), shots = resolve(process.env.SHOTS || 'shots')
mkdirSync(pictures); mkdirSync(shots, { recursive: true })
const ffmpeg = (...a) => execFileSync(engine, ['-hide_banner', '-loglevel', 'error', '-y', ...a])

// Pictures and videos that show nothing but patterns, made here so that the repository stays small.
const patterns = { Bars: 'smptehdbars=s=1200x800', Mandel: 'mandelbrot=s=1200x900', Card: 'testsrc2=s=900x1200', Gradient: 'gradients=s=1200x800:c0=orange:c1=navy:seed=3:x0=0:y0=0:x1=1200:y1=800', Life: 'cellauto=s=1200x800:rule=110' }
for (const [name, source] of Object.entries(patterns)) ffmpeg('-f', 'lavfi', '-i', source, '-frames:v', '1', '-q:v', '3', '-update', '1', join(pictures, name + '.jpg'))
copyFileSync(join(pictures, 'Bars.jpg'), join(pictures, 'Bars copy.jpg'))
for (const [name, size, tone] of [['One', '640x360', 440], ['Two', '360x640', 660]]) ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=${size}:r=25:d=3`, '-f', 'lavfi', '-i', `sine=${tone}:d=3`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(pictures, name + '.mp4'))

const check = (fine, what) => { if (!fine) throw new Error('Not so: ' + what) }
const until = async (what, test, seconds = 20) => { for (let i = 0; i < seconds * 10; i++) { const r = await test(); if (r) return r; await new Promise(r => setTimeout(r, 100)) } throw new Error('Did not happen: ' + what) }
/** What the engine says about a file. */
const about = path => { try { execFileSync(engine, ['-hide_banner', '-i', path], { stdio: 'pipe' }) } catch (e) { return String(e.stderr) } }
const tile = (p, name) => p.locator(`.tile[title="${name}"]`)
/** Waits for a message, also one that has gone again, and forgets it and those before it. */
const toast = (p, text, timeout = 20000) => p.waitForFunction(text => { const n = messages.findIndex(m => m.includes(text)); return n >= 0 && messages.splice(0, n + 1) }, text, { timeout })
const slide = (p, label, v) => p.evaluate(([l, v]) => {
  const e = [...document.querySelectorAll('.panel input[type=range]')].find(r => r.getAttribute('aria-label')?.startsWith(l))
  if (!e) throw new Error('no slider ' + l)
  e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }))
}, [label, v])
/** Presses the button that saves. The tool that drives the browser copies everything the page sends, which with a large picture takes it longer than a click may last. */
const saves = p => p.evaluate(() => setTimeout(() => document.querySelector('.dialog button.main').click()))
/** Answers the next dialog of the system, which a test has not. */
const answer = (p, value) => p.evaluate(value => {
  const real = window.fetch
  window.fetch = (address, about) => { if (!address.endsWith('api/choose')) return real(address, about); window.fetch = real; return Promise.resolve(Response.json(value)) }
}, value)
/** The colour in the middle of what the editor shows. */
const middle = p => p.evaluate(() => { const c = document.querySelector('.stage canvas'), d = document.createElement('canvas'); d.width = d.height = 8; const x = d.getContext('2d'); x.drawImage(c, 0, 0, 8, 8); return [...x.getImageData(4, 4, 1, 1).data].slice(0, 3) })
const pick = async (p, ...names) => { for (const n of names) { await tile(p, n).hover(); await tile(p, n).locator('.tick').click() } }

const parts = {
  async library(open) {
    const { page: p, api, folder } = await open()
    await until('all files are there', async () => await p.locator('.tile').count() === 8)
    await tile(p, 'Mandel.jpg').click()
    await p.waitForSelector('.viewer'); await p.keyboard.press('f'); await p.keyboard.press('i')
    await until('it is a favourite', async () => (await api('library')).own.favourites?.length === 1)
    for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowRight')
    await p.keyboard.press('Control++'); await p.keyboard.press('Escape')
    await p.waitForSelector('.viewer', { state: 'detached' })
    await p.click('.side button:has-text("Favorites")')
    await until('only the favourite is shown', async () => await p.locator('.tile').count() === 1)
    await p.click('.side button:has-text("Videos")')
    await until('both videos are shown', async () => await p.locator('.tile').count() === 2)
    await p.click('.side button:has-text("All")')
    await until('all files are shown again', async () => await p.locator('.tile').count() === 8)
    // A tile can move while pictures come in, so the click may open another file: rename only once the box names Card.jpg.
    await until('the rename box is for Card.jpg', async () => {
      if (await p.locator('.viewer').count()) { await p.keyboard.press('Escape'); await p.waitForSelector('.viewer', { state: 'detached' }) }
      await tile(p, 'Card.jpg').click(); await p.waitForSelector('.viewer'); await p.keyboard.press('F2')
      const box = p.locator('.dialog input')
      await box.waitFor({ timeout: 5000 }).catch(() => 0)
      if (await box.count() && await box.inputValue() === 'Card.jpg') return true
      if (await box.count()) await p.keyboard.press('Escape')
      return false
    }, 60)
    await p.fill('.dialog input', 'Renamed.jpg'); await p.keyboard.press('Enter')
    await until('the file has its new name', () => existsSync(join(folder, 'Renamed.jpg')) && !existsSync(join(folder, 'Card.jpg')))
  },

  async cloudshare(open) {
    // Two apps on this computer find each other and send photos, as two computers on one network do.
    const inbox = join(work, 'cloudshare-in')
    const a = await open({ env: { INGUN_CLOUDSHARE: join(work, 'cloudshare-a') } }), b = await open({ env: { INGUN_CLOUDSHARE: inbox } })
    const p = a.page, q = b.page
    await p.click('.side button:has-text("Settings")')
    await p.click('label.toggle:has-text("Use CloudShare") input')
    await until('CloudShare is on', async () => (await a.api('cloudshare', { do: 'state' })).on)
    await p.keyboard.press('Escape')
    await b.api('cloudshare', { do: 'on' })
    await until('the pictures are there', async () => await p.locator('.tile').count() === 8)
    await pick(p, 'Bars.jpg', 'Gradient.jpg')
    await p.click('.bar button[aria-label="Send with CloudShare"]')
    const name = (await b.api('cloudshare', { do: 'state' })).name
    await p.waitForSelector(`.dialog button.place:has-text("${name}")`, { timeout: 30000 })
    await p.screenshot({ path: join(shots, 'cloudshare-choose.png') })
    await p.click(`.dialog button.place:has-text("${name}")`)
    // Both screens show the same number, and the other side accepts.
    await q.waitForSelector('.dialog .code')
    const shown = async page => (await page.locator('.dialog .code').getAttribute('aria-label'))
    await until('the sender shows the number', async () => /^\d{4}$/.test(await shown(p) || ''))
    check(await shown(p) === await shown(q), 'both show the same number')
    await q.screenshot({ path: join(shots, 'cloudshare-offer.png') })
    await q.click('.dialog button:has-text("Accept")')
    await until('the photos arrived', () => existsSync(join(inbox, 'Bars.jpg')) && existsSync(join(inbox, 'Gradient.jpg')), 60)
    check(statSync(join(inbox, 'Bars.jpg')).size === statSync(join(a.folder, 'Bars.jpg')).size, 'the whole photo arrived')
    await until('the sender was told', () => p.evaluate(() => messages.some(m => m.includes('2 items went to'))))
    await until('the receiver was told', () => q.evaluate(() => messages.some(m => m.includes('2 items from'))))
  },

  async looks(open) {
    // Every language and both looks: nothing may stick out of its button.
    const { page: p } = await open({ size: [1000, 700] })
    const wide = () => p.evaluate(() => [...document.querySelectorAll('button,.head,.field')].filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'hidden').map(e => e.className + ': ' + e.textContent.trim().slice(0, 50)))
    await p.click('.side button:has-text("Settings")')
    for (const l of ['en', 'th', 'zh', 'ja', 'ko', 'vi', 'id', 'de', 'fr', 'es', 'pt', 'ru']) {
      await p.selectOption('.settings select', l)
      await until('the page speaks ' + l, () => p.evaluate(l => document.documentElement.lang === l, l))
      await p.waitForTimeout(150)
      const out = await wide()
      check(!out.length, `${l} fits: ${out.join(' | ')}`)
      if (['de', 'ru', 'ja'].includes(l)) await p.screenshot({ path: join(shots, `settings-${l}.jpg`), type: 'jpeg' })
    }
    await p.selectOption('.settings select', 'en')
    await p.click('.settings button[aria-label="Dark"]')
    check(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'the dark look is on')
    await p.click('.settings button:has-text("Licenses")')
    await p.waitForSelector('.dialog pre:has-text("GNU GENERAL PUBLIC LICENSE")')
  },

  async photo(open) {
    const { page: p, folder, api } = await open({ size: [1100, 760] })
    await tile(p, 'Gradient.jpg').click(); await p.keyboard.press('Control+e'); await p.waitForSelector('.rail button')
    const tool = i => p.click(`.rail button:nth-child(${i})`), press = s => p.click(`.panel button:has-text("${s}")`)
    const pull = async (x1, y1, x2, y2) => { const b = await p.locator('.stage canvas').first().boundingBox(), at = (x, y) => [b.x + x * b.width, b.y + y * b.height]; await p.mouse.move(...at(x1, y1)); await p.mouse.down(); for (let i = 1; i <= 6; i++) await p.mouse.move(...at(x1 + (x2 - x1) * i / 6, y1 + (y2 - y1) * i / 6)); await p.mouse.up() }
    await until('the picture is shown', async () => (await middle(p)).some(v => v > 20))
    const before = await middle(p)
    await tool(2); await slide(p, 'Exposure', 60)
    await until('it became brighter', async () => { const now = await middle(p); return now.reduce((a, b) => a + b) > before.reduce((a, b) => a + b) + 40 })
    await p.keyboard.press('Control+z')
    await until('undo brings it back', async () => (await middle(p)).every((v, i) => Math.abs(v - before[i]) < 4))
    await p.keyboard.press('Control+y')
    await tool(1); await p.click('.chip:has-text("4:5")'); await slide(p, 'Straighten', 6)
    await tool(3); await p.click('.looks button:has-text("Teal")')
    await tool(4); await slide(p, 'Vignette', 60)
    await tool(5); await press('Brush'); await pull(.3, .3, .5, .35)
    await tool(6); await pull(.2, .2, .3, .25)
    await tool(8); await press('Add text'); await p.fill('.panel textarea', 'สวัสดี IngUn')
    await tool(9); await pull(.1, .8, .7, .9)
    await tool(10); await p.click('.panel button[aria-label="Star"]')
    await tool(11); await p.click('.chip:has-text("Instant")')
    await p.waitForTimeout(500); await p.screenshot({ path: join(shots, 'photo.jpg'), type: 'jpeg' })
    // First a copy, then the picture itself, which keeps its original.
    await p.keyboard.press('Control+Shift+s'); await p.waitForSelector('.dialog button.main'); await saves(p); await p.waitForSelector('.dialog', { state: 'detached', timeout: 120000 })
    await until('the copy is in the folder', () => readdirSync(folder).some(f => /edited/i.test(f)))
    const path = join(folder, 'Gradient.jpg'), old = readFileSync(path)
    await p.keyboard.press('Control+s')
    await until('the picture is saved', () => !readFileSync(path).equals(old))
    await until('its original is kept', async () => (await api('recipe', { path })).original)
    await api('restore', { path })
    check(readFileSync(path).equals(old), 'the original comes back unchanged')
  },

  async film(open) {
    const { page: p, folder, home } = await open({ size: [1300, 820] })
    const tool = s => p.click(`.rail button:has-text("${s}")`), film = () => p.evaluate(async () => (await import('./js/film.js')).openFilm.now.film)
    await pick(p, 'One.mp4', 'Mandel.jpg', 'Two.mp4')
    await p.click('button:has-text("Make a video")'); await p.waitForSelector('.clip.main >> nth=2')
    await p.click('.lanes .change >> nth=0'); await p.click('.changes button:has-text("Circle")')
    await p.click('.lanes .change >> nth=1'); await p.click('.changes button:has-text("Glitch")')
    const coming = (kind, out) => p.click(`.panel h3:has-text("${out ? 'Going out' : 'Coming in'}") + .chips .chip:has-text("${kind}")`)
    await p.keyboard.press('Home'); await tool('Text'); await p.click('.panel button:has-text("Add text")'); await p.fill('.panel textarea', 'ทริป'); await coming('Rise')
    // A style with a font of its own; words that fall in and zoom away, each in its own time.
    await p.click('.panel button[aria-label="Style"] >> nth=8'); await coming('Drop'); await coming('Zoom', true)
    await slide(p, 'Duration', 1.2)
    const words = async () => (await film()).texts.find(l => l.layer.text === 'ทริป')
    await until('the words come in and go out their own ways', async () => { const l = await words(); return l.motion === 'drop' && l.motionOut === 'zoom' && Math.abs(l.inLong - 1.2) < .01 && l.layer.font === 'Kanit' && l.layer.color2 })
    // Larger with the slider, with the corner and with the wheel.
    await slide(p, 'Size', .3)
    await until('the slider makes the words larger', async () => Math.abs((await words()).layer.size - .3) < .001)
    // Trying a motion plays it for a moment, and the handles only show while nothing plays, so each try waits for them.
    // It goes to a moment inside the words, wherever they start, and chooses them, as the handles show only then.
    const handlesShow = () => until('the handles show on the words', () => p.evaluate(async () => {
      const f = (await import('./js/film.js')).openFilm.now, l = f.film.texts.find(l => l.layer.text === 'ทริป')
      if (f.chosen !== l.id) f.choose(l.id)
      f.seek(l.at + Math.min(1.4, l.long / 2))
      const b = document.querySelector('.filming .handles'); return b && !b.hidden && b.getBoundingClientRect().width > 0
    }), 30)
    let handle
    for (let i = 0; i < 5 && (await words()).layer.size <= .33; i++) {
      await handlesShow(); await p.waitForTimeout(300)
      const corner = await p.locator('.filming .handles .se').boundingBox(); handle = await p.locator('.filming .handles').boundingBox()
      if (!corner || !handle) continue
      await p.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2); await p.mouse.down()
      await p.mouse.move(corner.x + corner.width / 2 + handle.width * .2, corner.y + corner.height / 2 + handle.height * .2, { steps: 8 }); await p.mouse.up()
      await p.waitForTimeout(400)
    }
    const grown = (await words()).layer.size
    check(grown > .33, `the corner makes the words larger: ${grown}`)
    await handlesShow(); handle = await p.locator('.filming .handles').boundingBox()
    const before = (await words()).layer.size
    await p.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await p.mouse.wheel(0, -300)
    await until('the wheel makes the words larger', async () => (await words()).layer.size > before * 1.2)
    await p.click('.panel button:has-text("Center left to right")')
    await until('the words are in the middle', async () => (await words()).layer.x === .5)
    await p.click('.clip.main >> nth=1'); await tool('Filters'); await p.click('.looks button:has-text("Golden")')
    await tool('Motion'); await p.click('.panel button:has-text("Zoom in")'); await coming('Spin'); await coming('Fade', true)
    await until('the new ways to come in and change are kept', async () => { const f = await film(); return f.main[2].change?.kind === 'glitch' && f.main[1].appear === 'spin' && f.main[1].appearOut === 'fade' })
    // Each layer can be chosen, hidden and locked on its own.
    await tool('Layers')
    await p.click('.layer:has-text("ทริป") button[aria-label="Hide"]'); await until('the words are hidden', async () => (await words()).hidden === true)
    await p.click('.layer:has-text("ทริป") button[aria-label="Show"]'); await until('and shown again', async () => !(await words()).hidden)
    await p.click('.layer:has-text("Mandel") button[aria-label="Lock"]'); await until('the picture is locked', async () => (await film()).main.find(c => c.path.endsWith('Mandel.jpg'))?.locked === true)
    await p.click('.layer:has-text("ทริป") .pick'); await p.waitForSelector('.panel textarea')
    writeFileSync(join(folder, 'words.srt'), '1\r\n00:00:00,500 --> 00:00:01,500\r\nสวัสดี\r\n\r\n2\r\n00:00:02,000 --> 00:00:03,250\r\nHello\r\nthere\r\n')
    ffmpeg('-f', 'lavfi', '-i', 'sine=220:d=2', join(folder, 'tune.wav'))
    await p.evaluate(async paths => (await import('./js/film.js')).openFilm.now.addPaths(paths), [join(folder, 'words.srt'), join(folder, 'tune.wav')])
    await until('subtitles and music are there', async () => { const f = await film(); return f.texts.length === 3 && f.sounds.length === 1 })
    check((await film()).texts.some(s => s.layer.text === 'Hello\nthere' && Math.abs(s.at - 2) < .01 && Math.abs(s.long - 1.25) < .01), 'the subtitles are at their times')
    await p.click('.clip.main >> nth=0'); await p.keyboard.press('Home'); for (let i = 0; i < 20; i++) await p.keyboard.press('ArrowRight')
    await p.keyboard.press('s')
    await until('the clip is split', async () => (await film()).main.length === 4)
    await p.keyboard.press('Control+z')
    await until('and whole again', async () => (await film()).main.length === 3)
    const project = join(folder, 'Trip.ingunfilm')
    await answer(p, project); await p.keyboard.press('Control+s'); await until('the project is saved', () => existsSync(project))
    const saved = await film()
    await p.waitForTimeout(500); await p.screenshot({ path: join(shots, 'film.jpg'), type: 'jpeg' })
    // The smallest size, because this computer draws without a graphics card.
    await p.keyboard.press('Control+e'); await p.selectOption('.dialog select >> nth=1', '480'); await p.click('.dialog button.main'); await toast(p, 'Finished', 400000)
    const done = await p.evaluate(async () => (await import('./js/film.js')).openFilm.done), out = done?.path || done
    const text = about(out), long = await p.evaluate(async () => { const { openFilm } = await import('./js/film.js'), { lay } = await import('./js/film-model.js'); return lay(openFilm.now.film).total })
    const [, h, m, s] = /Duration: (\d+):(\d+):([\d.]+)/.exec(text)
    check(Math.abs(h * 3600 + m * 60 + +s - long) < .2, `the film is ${long} s long: ${text}`)
    check(/Video: h264/.test(text) && /Audio: aac/.test(text), 'the film has a picture and sound: ' + text)
    await p.keyboard.press('Escape'); await p.waitForSelector('.filming', { state: 'detached' })
    await p.evaluate(async path => (await import('./js/app.js')).openFilm([], path), project)
    await p.waitForSelector('.clip.main >> nth=2')
    deepStrictEqual(await film(), saved)
  },

  async long(open) {
    // Many videos must not take the connections that everything else needs.
    const heavy = join(work, 'heavy'); mkdirSync(heavy)
    ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=12,noise=alls=50:allf=t', '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '20M', '-pix_fmt', 'yuv420p', join(heavy, 'V0.mp4'))
    for (let i = 1; i < 10; i++) copyFileSync(join(heavy, 'V0.mp4'), join(heavy, `V${i}.mp4`))
    const { page: p } = await open({ pictures: heavy })
    await p.evaluate(async () => { const { lib } = await import('./js/items.js'); await (await import('./js/app.js')).openFilm([...lib.by.values()]) })
    await p.waitForSelector('.clip.main >> nth=9')
    for (let i = 0; i < 10; i++) {
      await p.evaluate(async at => (await import('./js/film.js')).openFilm.now.seek(at), i * 12 + 4); await p.waitForTimeout(400)
      check(await p.evaluate(() => Promise.race([fetch('api/cache', { method: 'POST', body: '' }).then(r => r.ok), new Promise(r => setTimeout(r, 15000))])), 'the app answers with ' + (i + 1) + ' videos open')
    }
  },

  async busy(open) {
    if (process.platform === 'win32') return
    // Thumbnails that take long must not hold up what the person does. Here the engine needs three seconds for each.
    const slow = join(work, 'slow'); writeFileSync(slow, `#!/bin/sh\nsleep 3\nexec "${engine}" "$@"\n`); chmodSync(slow, 0o755)
    const { page: p, folder } = await open({ env: { INGUN_ENGINE: slow } })
    await p.evaluate(folder => { for (let i = 0; i < 24; i++) new Image().src = `still?p=${encodeURIComponent(folder + '/One.mp4')}&t=${i / 10}` }, folder)
    await p.waitForTimeout(300)
    const from = Date.now()
    await p.evaluate(async folder => (await import('./js/core.js')).api('rename', { path: folder + '/Card.jpg', name: 'Moved.jpg' }), folder)
    check(Date.now() - from < 2000 && existsSync(join(folder, 'Moved.jpg')), 'a file is renamed at once, not after ' + (Date.now() - from) + ' ms')
  },

  async many(open) {
    const { page: p, folder, api } = await open({ size: [1300, 820] })
    await p.click('.side button:has-text("Collage")'); await p.waitForSelector('.picker button')
    for (let i = 0; i < 4; i++) await p.click(`.picker button >> nth=${i}`)
    await p.click('.dialog button.main'); await p.waitForSelector('.plans'); await p.click('.plans button >> nth=2')
    await p.waitForTimeout(700); await p.screenshot({ path: join(shots, 'collage.jpg'), type: 'jpeg' })
    await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('Control+s'); await p.waitForSelector('.dialog button.main'); await saves(p); await toast(p, 'Collage', 120000); await p.keyboard.press('Escape'); await p.waitForSelector('.plans', { state: 'detached' })
    await p.click('.side button:has-text("many at once")'); await p.waitForSelector('.picker button'); for (let i = 0; i < 3; i++) await p.click(`.picker button >> nth=${i}`)
    await p.click('.dialog button.main'); await p.waitForSelector('.batch'); await p.click('.panel button:has-text("Longer side")'); await p.click('text=Improve automatically'); await p.fill('.panel input[placeholder="Text on every photo"]', '© IngUn')
    await p.click('.top button.main'); await toast(p, 'photos saved', 120000)
    check(readdirSync(join(folder, 'Edited')).length === 3, 'three photos were saved')
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForSelector('.batch', { state: 'detached' })
    const equal = (await api('twins')).filter(g => g.equal)
    check(equal.length === 1 && equal[0].paths.length === 2, 'the one pair of equal files is found')
    await p.click('.side button:has-text("Find dup")'); await p.waitForSelector('.twins section')
  },

  async family(open) {
    if (process.platform !== 'linux') return
    // Two apps that only write down what they were given.
    const apps = join(work, 'apps'); mkdirSync(apps)
    for (const id of ['compress', 'antivirus', 'explorer']) { writeFileSync(join(apps, id), `#!/bin/sh\nprintf '%s\\n' "$@" > "$0.txt"\n`); chmodSync(join(apps, id), 0o755) }
    const { page: p, folder } = await open({ env: { INGUN_COMPANIONS: apps } })
    for (const [text, id, wish] of [['IngUn Compress', 'compress', `--compress\n${join(folder, 'Bars.jpg')}\n`], ['IngUn Antivirus', 'antivirus', `--scan\n${join(folder, 'Bars.jpg')}\n`], ['IngUn Explorer', 'explorer', folder + '\n']]) {
      await tile(p, 'Bars.jpg').click({ button: 'right' }); await p.click(`.menu button:has-text("${text}")`)
      await until(text + ' gets the file', () => existsSync(join(apps, id + '.txt')) && readFileSync(join(apps, id + '.txt'), 'utf8') === wish)
    }
  },

  async update(open) {
    // A copy of the program, because it replaces itself.
    const place = join(work, 'installed'), own = join(place, 'ingun-photos' + (process.platform === 'win32' ? '.exe' : ''))
    mkdirSync(place); copyFileSync(process.env.APP || fileURLToPath(new URL('../target/debug/' + own.split(/[\\/]/).pop(), import.meta.url)), own); chmodSync(own, 0o755)
    const next = join(work, 'ingun-photos'); mkdirSync(next)
    writeFileSync(join(next, 'ingun-photos'), '#!/bin/sh\necho new\n'); writeFileSync(join(next, 'ffmpeg'), 'new engine')
    execFileSync('tar', ['-czf', 'next.tar.gz', 'ingun-photos'], { cwd: work })
    const data = readFileSync(join(work, 'next.tar.gz')), files = {}
    for (const kind of ['windows', 'windows-portable', 'macos', 'linux-tar-x64', 'linux-tar-arm64']) files[kind] = { name: 'next.tar.gz', size: data.length, sha256: createHash('sha256').update(data).digest('hex') }
    let sent = Buffer.from(data); sent[20] ^= 1
    const server = createServer((q, a) => {
      if (q.url === '/latest/download/update-desktop.json') a.end(JSON.stringify({ version: '9.0.0', date: '2030-01-01', notes: { en: ['Everything is new'], th: ['ใหม่หมด'] }, files }))
      else if (q.url === '/download/v9.0.0/next.tar.gz') a.end(sent)
      else a.writeHead(404).end()
    }).listen(0, '127.0.0.1')
    await new Promise(r => server.once('listening', r))
    try {
      const { page: p, home } = await open({ program: own, env: { INGUN_UPDATES: `http://127.0.0.1:${server.address().port}` }, settings: { updates: true } })
      await toast(p, '9.0.0'); await p.click('.side .new'); await p.waitForSelector('.dialog li:has-text("Everything is new")')
      await p.screenshot({ path: join(shots, 'update.jpg'), type: 'jpeg' })
      await p.click('.dialog button.main'); await toast(p, 'damaged')
      check(!existsSync(join(home, 'update', 'next.tar.gz')), 'a file that is not the right one is thrown away')
      if (process.platform !== 'linux') return
      sent = data
      await p.click('.side .new'); await p.click('.dialog button.main')
      await until('the new version is in place', () => statSync(own).size < 100 && readFileSync(join(place, 'ffmpeg'), 'utf8') === 'new engine')
    } finally { server.close() }
  },
}

const wish = process.argv.slice(2), names = Object.keys(parts).filter(n => !wish.length || wish.includes(n))
// The longest first.
names.sort((a, b) => ['film', 'photo', 'many', 'long'].includes(b) - ['film', 'photo', 'many', 'long'].includes(a))
let bad = 0
async function run() {
  for (let name; (name = names.shift());) {
    const from = Date.now(), open = []
    try {
      await parts[name](async about => { const a = await start({ pictures, ...about }); open.push(a); return a })
      const wrong = open.flatMap(a => a.errors).filter(e => name !== 'update' || !/damaged|status of 500/.test(e))
      if (wrong.length) throw new Error('The page reported errors:\n' + wrong.slice(0, 5).join('\n'))
      console.log(`ok   ${name} (${((Date.now() - from) / 1000).toFixed(1)} s)`)
    } catch (e) {
      bad++
      console.log(`FAIL ${name}: ${e.stack}`)
      for (const a of open) { console.log(a.errors.slice(0, 5).join('\n')); await a.page.screenshot({ path: join(shots, `failed-${name}.png`) }).catch(() => 0) }
    }
    for (const a of open) await a.stop().catch(e => console.log(e.message))
  }
}
await Promise.all([run(), run()])
rmSync(work, { recursive: true, force: true })
process.exit(bad ? 1 : 0)
