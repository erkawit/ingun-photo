// Starts the program without its window and opens its page in a browser, for the tests and the screenshots.
import { spawn } from 'node:child_process'
import { cpSync, mkdtempSync, mkdirSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright')

/** `pictures` is copied, so that the tests can change the files. */
export async function start({ pictures, settings = {}, size = [1360, 860], scale = 1, env = {}, args = [], program = process.env.APP || fileURLToPath(new URL('../target/debug/ingun-photos' + (process.platform === 'win32' ? '.exe' : ''), import.meta.url)) } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'ingun-photos-')))
  const home = join(root, 'home'), folder = join(root, 'Pictures')
  mkdirSync(home); mkdirSync(folder)
  if (pictures) cpSync(pictures, folder, { recursive: true, preserveTimestamps: true })
  const app = spawn(program, ['--serve', ...args], { env: { ...process.env, INGUN_HOME: home, ...env }, stdio: ['pipe', 'pipe', 'inherit'] })
  const address = await new Promise((done, no) => { app.stdout.once('data', d => done(String(d).trim())); app.once('exit', c => no(new Error('The program ended: ' + c))) })
  const api = async (name, body) => { const r = await fetch(address + 'api/' + name, { method: 'POST', body: body === undefined ? '' : JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json() }
  await api('settings', { language: 'en', updates: false, still: true, ...settings })
  await api('folders', { folders: [folder] })
  for (let i = 0; i < 200 && pictures && !(await api('library')).items.length; i++) await new Promise(r => setTimeout(r, 100))
  const browser = await playwright.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...process.env.CHROMIUM && { executablePath: process.env.CHROMIUM } })
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: scale })
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', e => errors.push(e.stack || e.message))
  // A message goes away after five seconds, which a busy machine can take to look. So the page keeps what they said.
  await page.addInitScript(() => {
    window.messages = []
    new MutationObserver(all => { for (const m of all) if (m.target.id === 'toasts') for (const n of m.addedNodes) messages.push(n.textContent) }).observe(document, { childList: true, subtree: true })
  })
  await page.goto(address)
  await page.waitForSelector('.side')
  return { page, api, folder, home, errors, root, address, async stop() { await browser.close(); const gone = new Promise(r => app.once('exit', r)); app.stdin.end(); await gone; rmSync(root, { recursive: true, force: true }) } }
}
