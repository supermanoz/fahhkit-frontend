#!/usr/bin/env node
// One-off / idempotent: turns every hero's map-marker strip (map/idle.png,
// map/run.png) into LOSSLESS WebP and points manifest.json at it. Every
// pixel that can be seen is verified identical before the PNG is replaced
// (only the RGB hidden under fully transparent pixels may differ, which is
// never drawn). Originals are backed up to assets-src/ like optimize-images.
//   node scripts/convert-hero-strips.mjs [--dry]
// New strips are written as WebP directly by scripts/_sprite_strip_lib.py.
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const ROOT = path.resolve(import.meta.dirname, '..')
const HEROES = path.join(ROOT, 'src/assets/heroes')
const BACKUP = path.join(ROOT, 'assets-src/assets/heroes')
const dry = process.argv.includes('--dry')
let before = 0
let after = 0

for (const hero of fs.readdirSync(HEROES)) {
  const dir = path.join(HEROES, hero)
  const mf = path.join(dir, 'manifest.json')
  if (!fs.existsSync(mf)) continue
  const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'))
  let changed = false
  for (const [key, entry] of Object.entries(manifest.map || {})) {
    if (!entry.file.endsWith('.png')) continue
    const from = path.join(dir, entry.file)
    const out = from.replace(/\.png$/, '.webp')
    const buf = await sharp(from).webp({ lossless: true, effort: 6 }).toBuffer()
    const a = await sharp(from).ensureAlpha().raw().toBuffer()
    const b = await sharp(buf).ensureAlpha().raw().toBuffer()
    if (a.length !== b.length) throw new Error(`size mismatch: ${from}`)
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 3] === 0 && b[i + 3] === 0) continue // hidden RGB, never drawn
      if (
        a[i] !== b[i] ||
        a[i + 1] !== b[i + 1] ||
        a[i + 2] !== b[i + 2] ||
        a[i + 3] !== b[i + 3]
      )
        throw new Error(`visible pixel differs: ${from} @${i / 4}`)
    }
    const size = fs.statSync(from).size
    before += size
    after += buf.length
    console.log(
      `${hero}/${entry.file}: ${(size / 1024) | 0} KB -> ${(buf.length / 1024) | 0} KB`
    )
    if (dry) continue
    const backup = path.join(BACKUP, hero, entry.file)
    fs.mkdirSync(path.dirname(backup), { recursive: true })
    if (!fs.existsSync(backup)) fs.copyFileSync(from, backup)
    fs.writeFileSync(out, buf)
    fs.rmSync(from)
    entry.file = entry.file.replace(/\.png$/, '.webp')
    changed = true
    void key
  }
  if (changed) fs.writeFileSync(mf, JSON.stringify(manifest, null, 2) + '\n')
}
console.log(
  `strips: ${(before / 1048576).toFixed(2)} MB -> ${(after / 1048576).toFixed(2)} MB${dry ? ' (dry run)' : ''}`
)
