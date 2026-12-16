import type { AllocationStatus } from '@/lib/engine/packing.ts'

/** How each piece is shown on cut plans and in the offcut log. Colour always comes with the label. */
export const STATUS_STYLE: Record<AllocationStatus, { label: string; short: string; fill: string; line: string }> = {
  'Original sheet allocation': {
    label: 'Original sheet',
    short: 'Original',
    fill: 'var(--color-plan-original)',
    line: 'var(--color-plan-original-line)',
  },
  'Offcut reused from another wall': {
    label: 'Offcut from another wall',
    short: 'Other wall',
    fill: 'var(--color-plan-reused)',
    line: 'var(--color-plan-reused-line)',
  },
  'Offcut reused within same wall': {
    label: 'Offcut from the same wall',
    short: 'Same wall',
    fill: 'var(--color-plan-same)',
    line: 'var(--color-plan-same-line)',
  },
  'Full sheet consumed - irregular deduction cut': {
    label: 'Full sheet for an L/U cut',
    short: 'L/U cut',
    fill: 'var(--color-plan-full)',
    line: 'var(--color-plan-full-line)',
  },
}

export function StatusSwatch({ status }: { status: AllocationStatus }) {
  const s = STATUS_STYLE[status]
  return (
    <span
      aria-hidden="true"
      className="inline-block size-3 shrink-0 border"
      style={{ background: s.fill, borderColor: s.line }}
    />
  )
}
