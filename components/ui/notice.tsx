import type { ReactNode } from 'react'

type Tone = 'error' | 'success' | 'warning' | 'info'

const TONES: Record<Tone, string> = {
  error: 'border-danger bg-danger-bg text-danger',
  success: 'border-ok bg-ok-bg text-ok',
  warning: 'border-senses-yellow bg-warn-bg text-warn',
  info: 'border-senses-teal bg-white text-senses-gray-800',
}

/** A message in a coloured strip. Errors are announced to screen readers straight away. */
export function Notice({ tone, children, className = '' }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`border-l-2 px-3 py-2 text-sm ${TONES[tone]} ${className}`}
    >
      {children}
    </div>
  )
}

/** Small label for a role, status or flag. Always text, never colour alone. */
export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'neutral' | 'yellow' | 'ok' | 'danger' | 'dark'
}) {
  const cls = {
    neutral: 'bg-senses-gray-50 text-senses-gray-700',
    yellow: 'bg-senses-yellow-10 text-senses-black',
    ok: 'bg-ok-bg text-ok',
    danger: 'bg-danger-bg text-danger',
    dark: 'bg-senses-black text-white',
  }[tone]
  return <span className={`inline-block px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cls}`}>{children}</span>
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="border border-dashed border-senses-gray-200 bg-white px-6 py-12 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-senses-gray-600">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
