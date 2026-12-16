// Golden tests: the web engine must give exactly the results of the RAMA desktop app (v1.34).
// tests/golden/expected/*.json were produced by the desktop app's own code (scripts/golden/run_python.py)
// from the projects in tests/golden/fixtures. Numbers are compared exactly, not approximately.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { canon, type Fixture } from './canon.ts'

const root = join(import.meta.dirname, '.')

const fixtures = readdirSync(join(root, 'fixtures')).filter((f) => f.endsWith('.json'))
assert.ok(fixtures.length > 0, 'no golden fixtures found')

for (const name of fixtures) {
  test(`matches the desktop app: ${name}`, () => {
    const fx = JSON.parse(readFileSync(join(root, 'fixtures', name), 'utf8')) as Fixture
    const expected = JSON.parse(readFileSync(join(root, 'expected', name), 'utf8'))
    // Round-trip through JSON so both sides compare plain data.
    const actual = JSON.parse(JSON.stringify(canon(fx)))
    assert.deepStrictEqual(actual, expected)
  })
}
