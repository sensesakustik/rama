// Developer aid: prints the first differences between the web engine and the desktop app for one fixture.
//   node --conditions=react-server tests/golden/diff.ts random-01.json
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { canon } from './canon.ts'

const name = process.argv[2]
const root = import.meta.dirname
const actual = JSON.parse(JSON.stringify(canon(JSON.parse(readFileSync(join(root, 'fixtures', name), 'utf8')))))
const expected = JSON.parse(readFileSync(join(root, 'expected', name), 'utf8'))
let shown = 0
function walk(a: unknown, e: unknown, path: string) {
  if (shown >= 15) return
  if (typeof a === 'object' && a !== null && typeof e === 'object' && e !== null) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(e)])) {
      walk((a as Record<string, unknown>)[k], (e as Record<string, unknown>)[k], `${path}.${k}`)
    }
  } else if (a !== e) {
    shown++
    console.log(path, '  web:', JSON.stringify(a), '  desktop:', JSON.stringify(e))
  }
}
walk(actual, expected, name)
if (!shown) console.log(name, 'matches')
