import 'server-only'

/** The team works in India; reports show Indian time whatever the server's clock is set to. */
const TIME_ZONE = 'Asia/Kolkata'

function parts(date: Date) {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(date)
  const get = (type: string) => p.find((x) => x.type === type)?.value ?? ''
  return {
    day: get('day'),
    month: get('month'),
    year: get('year'),
    hour: get('hour'),
    minute: get('minute'),
    period: get('dayPeriod').toUpperCase(),
  }
}

/** "13-Dec-2026 | 09:05 PM", as in the desktop app's reports. */
export function reportTimestamp(date: Date, separator = ' | '): string {
  const t = parts(date)
  return `${t.day}-${t.month}-${t.year}${separator}${t.hour}:${t.minute} ${t.period}`
}

/** A file name without characters Windows doesn't allow. */
export function safeFileName(name: string): string {
  return (
    [...name.trim()]
      .filter((ch) => !'<>:"/\\|?*'.includes(ch) && ch >= ' ')
      .join('')
      .trim() || 'Project'
  )
}

/** Content-Disposition with a plain fallback and the exact (UTF-8) name. */
export function attachment(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, "'")
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
}
