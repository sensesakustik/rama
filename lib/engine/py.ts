// Small helpers that reproduce Python behaviour the RAMA desktop app relies on, so the web engine
// gives exactly the same numbers and the same ordering: round() with ties-to-even, str.casefold(),
// repr() of tuples (used to sort cut-plan groups) and tuple comparison (used by every sort key).

/** A value inside a Python-style sort key or tuple. */
export type PyValue = number | bigint | string | boolean | readonly PyValue[]

/** Python's tuple / list ordering: element by element, strings by code point. */
export function pyCompare(a: PyValue, b: PyValue): number {
  if (Array.isArray(a) && Array.isArray(b)) {
    const n = Math.min(a.length, b.length)
    for (let i = 0; i < n; i++) {
      const c = pyCompare(a[i], b[i])
      if (c !== 0) return c
    }
    return a.length - b.length
  }
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0
  const x = typeof a === 'boolean' ? Number(a) : a
  const y = typeof b === 'boolean' ? Number(b) : b
  if (typeof x === 'bigint' || typeof y === 'bigint') {
    const bx = BigInt(x as number | bigint)
    const by = BigInt(y as number | bigint)
    return bx < by ? -1 : bx > by ? 1 : 0
  }
  return (x as number) < (y as number) ? -1 : (x as number) > (y as number) ? 1 : 0
}

/** Python's sorted(items, key=...). Array.prototype.sort is stable, like Python's. */
export function sortedBy<T>(items: readonly T[], key: (item: T) => PyValue): T[] {
  const keyed = items.map((item) => ({ item, k: key(item) }))
  keyed.sort((a, b) => pyCompare(a.k, b.k))
  return keyed.map((x) => x.item)
}

/** str.casefold() for the text RAMA handles (names, codes, colours). */
export function casefold(s: string): string {
  return s.toLowerCase().replace(/ß/g, 'ss')
}

/** str.strip() with no arguments. */
export function strip(s: string): string {
  return s.replace(/^\s+|\s+$/g, '')
}

/**
 * Python's round(x, n): rounds the exact binary value, and an exact tie goes to the even digit.
 * toFixed() also rounds the exact value but sends ties up, so ties are detected and handled here.
 */
export function pyRound(x: number, n: number): number {
  if (!Number.isFinite(x) || x === 0) return x
  const sign = x < 0 ? -1 : 1
  const ax = Math.abs(x)
  if (ax >= 1e21) return x
  const exact = ax.toFixed(100)
  const [intPart, frac] = exact.split('.')
  const isTie = frac[n] === '5' && /^0*$/.test(frac.slice(n + 1))
  let text: string
  if (isTie) {
    const kept = n === 0 ? intPart : `${intPart}.${frac.slice(0, n)}`
    const lastDigit = Number(kept[kept.length - 1])
    text = lastDigit % 2 === 0 ? kept : ax.toFixed(n)
  } else {
    text = ax.toFixed(n)
  }
  return sign * Number(text)
}

/** f"{x:.{n}f}": Python formats with the same ties-to-even rule as round(). */
export function fixed(x: number, n: number): string {
  return pyRound(x, n).toFixed(n)
}

/** f"{x:,.{n}f}": fixed decimals with thousands separators. */
export function fixedGrouped(x: number, n: number): string {
  const [i, f] = fixed(x, n).split('.')
  const neg = i.startsWith('-')
  const digits = neg ? i.slice(1) : i
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${neg ? '-' : ''}${grouped}${f !== undefined ? `.${f}` : ''}`
}

function reprString(s: string): string {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'"
  let out = ''
  for (const ch of s) {
    const code = ch.codePointAt(0)!
    if (ch === '\\') out += '\\\\'
    else if (ch === quote) out += `\\${quote}`
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (code < 0x20 || code === 0x7f) out += `\\x${code.toString(16).padStart(2, '0')}`
    else out += ch
  }
  return quote + out + quote
}

/** repr() of a tuple of strings, ints and nested tuples, e.g. ('White', 'Plain Panel', (1220, 2440), '12'). */
export function pyRepr(value: PyValue): string {
  if (typeof value === 'string') return reprString(value)
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (typeof value === 'number' || typeof value === 'bigint') return String(value)
  const inner = value.map(pyRepr)
  return value.length === 1 ? `(${inner[0]},)` : `(${inner.join(', ')})`
}

/**
 * Python's built-in sum() of floats. Since Python 3.12 it uses Neumaier's compensated summation,
 * which can differ from a plain loop in the last digit; the desktop app runs on 3.12+.
 * (`+=` in a loop is still plain addition in Python, so only sum() calls use this.)
 */
export function pySum(values: Iterable<number>): number {
  let total = 0.0
  let c = 0.0
  for (const x of values) {
    const t = total + x
    if (Math.abs(total) >= Math.abs(x)) c += total - t + x
    else c += x - t + total
    total = t
  }
  if (c && Number.isFinite(c)) total += c
  return total
}

/** divmod() for non-negative integers. */
export function divmod(a: number, b: number): [number, number] {
  const q = Math.floor(a / b)
  return [q, a - q * b]
}
