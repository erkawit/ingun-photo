// Every text that the page asks for must be there, and in every language with the same places for values.
import { readFileSync, readdirSync } from 'node:fs'

const ui = new URL('../ui/', import.meta.url), { base } = await import(new URL('js/text.js', ui))
const wrong = [], used = new Set(), places = s => (s.match(/\{\d\}/g) || []).sort().join()
const { looks } = { looks: [...readFileSync(new URL('js/looks.js', ui), 'utf8').matchAll(/^ {2}(\w+): \{/gm)].map(m => m[1]) }
for (const f of readdirSync(new URL('js/', ui))) {
  if (f === 'icons.js' || f === 'text.js') continue
  const code = readFileSync(new URL('js/' + f, ui), 'utf8')
  // Whatever stands as a short text anywhere may be a key. What stands inside t() must be one.
  for (const [, k] of code.matchAll(/'(\w+)'/g)) if (base[k]) used.add(k)
  for (const [, k] of code.matchAll(/\bt\('(\w+)'(?! ?\+)/g)) if (!base[k]) wrong.push(`${f}: no text “${k}”`)
  for (const [, start] of code.matchAll(/\bt\('(\w+_)' ?\+/g)) Object.keys(base).filter(k => k.startsWith(start)).forEach(k => used.add(k))
  for (const [, k] of code.matchAll(/(?:^|[{,] ?)(\w+): \{ (?:texture|exposure|temp):? /gm)) used.add(k)
}
for (const l of looks) if (!base['look_' + l]) wrong.push(`no name for the look ${l}`)
for (const k of 'exposure contrast highlights shadows whites blacks temp tint vibrance saturation clarity texture dehaze sharpen denoise fade'.split(' ')) if (!base[k]) wrong.push(`no text “${k}”`)
for (const k of Object.keys(base)) if (!used.has(k)) wrong.push(`nobody uses “${k}”`)
for (const [k, [en, th]] of Object.entries(base)) if (!th || places(en) !== places(th)) wrong.push(`th: ${k}`)
for (const f of readdirSync(new URL('lang/', ui))) {
  const words = (await import(new URL('lang/' + f, ui))).default
  for (const k of Object.keys(base)) if (!words[k] || places(words[k]) !== places(base[k][0])) wrong.push(`${f}: ${k}`)
  for (const k of Object.keys(words)) if (!base[k]) wrong.push(`${f}: ${k} is not needed`)
}
console.log(wrong.length ? wrong.join('\n') : `${Object.keys(base).length} texts in ${readdirSync(new URL('lang/', ui)).length + 2} languages`)
process.exit(wrong.length ? 1 : 0)
