// Display formatting shared by the screens. Numbers use Indian grouping, like the reports.

const dateTime = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
})

const dateOnly = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
})

export function formatDateTime(value: Date | string): string {
  return dateTime.format(new Date(value))
}

export function formatDate(value: Date | string): string {
  return dateOnly.format(new Date(value))
}

/** "just now", "5 min ago", "3 h ago", then the date. */
export function formatRelative(value: Date | string, now = Date.now()): string {
  const diff = Math.round((now - new Date(value).getTime()) / 1000)
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} d ago`
  return formatDate(value)
}

export function formatNumber(value: number, digits = 0): string {
  return value.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`
}
