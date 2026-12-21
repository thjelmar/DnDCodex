// Manual check (T-281): prints each level of a multi-level .dd2vtt. Read only; prints no file content.
// Usage: node scripts/check-dd2vtt-levels.mjs "<path to .dd2vtt>"
import { readFileSync } from 'node:fs'
import { parseDd2vtt } from '../src/lib/dd2vtt.ts'

const path = process.argv[2]
if (!path) { console.error('Give the path of a .dd2vtt file.'); process.exit(1) }
const r = parseDd2vtt(readFileSync(path, 'utf8'))
if (!r.ok) { console.error('Could not read:', r.error); process.exit(1) }
const levels = r.map.levels ?? [r.map]
console.log(`${levels.length} level${levels.length === 1 ? '' : 's'}`)
levels.forEach((m, i) => {
  console.log(`${i}: ${m.levelName ?? '(single map)'} | ${m.cols}x${m.rows} | walls ${m.walls.length} | doors ${m.wallDoors.length} (${m.animatedDoors} animated) | lights ${m.lights.length}`)
})
if (r.map.warnings.length) console.log('Warnings:', r.map.warnings)
