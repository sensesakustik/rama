'use client'

import { useEffect, useRef, useState } from 'react'
import { buttonClass } from '@/components/ui/button'

const FILES = [
  { format: 'xlsx', label: 'Excel quantities', help: 'Summary, size-wise, sales, purchase and fabric sheets' },
  { format: 'pdf', label: 'Sales PDF', help: 'Sales quantities to share with the client' },
  { format: 'json', label: 'Project file', help: 'Opens in the RAMA desktop app' },
] as const

function fileNameFrom(header: string | null, fallback: string) {
  const star = header?.match(/filename\*=UTF-8''([^;]+)/i)
  if (star) return decodeURIComponent(star[1])
  return header?.match(/filename="?([^";]+)"?/i)?.[1] ?? fallback
}

/** Download menu. Reports come from the saved project, so unsaved changes must be saved first. */
export default function Downloads({ projectId, dirty }: { projectId: string; dirty: boolean }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const wrap = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  async function download(format: string) {
    setBusy(format)
    setError(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/export?format=${format}`)
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error ?? 'The download didn’t work. Try again.')
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileNameFrom(res.headers.get('Content-Disposition'), `RAMA.${format}`)
      a.click()
      URL.revokeObjectURL(url)
      setOpen(false)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
        className={buttonClass('secondary')}
      >
        Download ▾
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-72 border border-senses-gray-100 bg-white shadow-lg">
          {dirty && (
            <p className="border-b border-senses-gray-100 bg-warn-bg px-4 py-2 text-xs text-warn">
              Save first. Downloads use the saved project.
            </p>
          )}
          <ul>
            {FILES.map((f) => (
              <li key={f.format}>
                <button
                  type="button"
                  onClick={() => download(f.format)}
                  disabled={dirty || busy !== null}
                  className="block w-full px-4 py-2.5 text-left hover:bg-senses-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="block text-sm font-medium">{busy === f.format ? 'Preparing…' : f.label}</span>
                  <span className="block text-xs text-senses-gray-500">{f.help}</span>
                </button>
              </li>
            ))}
          </ul>
          {error && (
            <p role="alert" className="border-t border-senses-gray-100 px-4 py-2 text-xs text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
