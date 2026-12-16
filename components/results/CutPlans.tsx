'use client'

import { useState } from 'react'
import { fixed } from '@/lib/engine/py.ts'
import type { SheetLayout } from '@/lib/engine/packing.ts'
import type { SheetPool } from '@/lib/estimate-service'
import { Button } from '@/components/ui/button'
import { inputClass, labelClass } from '@/components/ui/field'
import { EmptyState } from '@/components/ui/notice'
import { STATUS_STYLE, StatusSwatch } from './status'

const FULL = 'Full sheet consumed - irregular deduction cut'

function SheetDrawing({ sheet }: { sheet: SheetLayout }) {
  const W = Math.max(sheet.width, 1)
  const H = Math.max(sheet.height, 1)
  const unit = Math.max(W, H) / 100
  const font = unit * 2.4
  const pad = unit * 3
  return (
    <svg
      viewBox={`${-pad} ${-pad} ${W + pad * 2} ${H + pad * 2}`}
      className="h-auto max-h-[560px] w-full"
      role="img"
      aria-label={`Raw sheet ${sheet.sheet_no}, ${sheet.width} by ${sheet.height} mm, with ${sheet.placed.length} pieces. The table below lists them.`}
    >
      <rect
        x={0}
        y={0}
        width={W}
        height={H}
        fill="var(--color-senses-gray)"
        stroke="var(--color-senses-black)"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
      {sheet.free.map(([fx, fy, fw, fh], i) => (
        <g key={`f${i}`}>
          <rect
            x={fx}
            y={fy}
            width={fw}
            height={fh}
            fill="var(--color-plan-free)"
            stroke="var(--color-senses-gray-300)"
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
          >
            <title>{`Offcut ${fw}×${fh} mm`}</title>
          </rect>
          {fw > unit * 10 && fh > unit * 5 && (
            <text
              x={fx + fw / 2}
              y={fy + fh / 2}
              fontSize={font * 0.9}
              textAnchor="middle"
              fill="var(--color-senses-gray-600)"
            >
              <tspan x={fx + fw / 2} dy="-0.2em">
                Offcut
              </tspan>
              <tspan x={fx + fw / 2} dy="1.2em">
                {fw}×{fh}
              </tspan>
            </text>
          )}
        </g>
      ))}
      {sheet.placed.map((p, i) => {
        const s = STATUS_STYLE[p.status]
        const wall = p.destination_wall.split(' / ').at(-1)
        const big = p.width > unit * 11 && p.height > unit * 6
        const small = p.width > unit * 6 && p.height > unit * 3
        return (
          <g key={`p${i}`}>
            <rect
              x={p.x}
              y={p.y}
              width={p.width}
              height={p.height}
              fill={s.fill}
              stroke={s.line}
              strokeWidth={1.6}
              vectorEffect="non-scaling-stroke"
            >
              <title>{`${p.destination_wall}: ${p.panel_size} mm — ${s.label}`}</title>
            </rect>
            {big ? (
              <text
                x={p.x + p.width / 2}
                y={p.y + p.height / 2}
                fontSize={font}
                fontWeight={700}
                textAnchor="middle"
                fill="var(--color-senses-black)"
              >
                <tspan x={p.x + p.width / 2} dy="-0.2em">
                  {p.status === FULL ? 'FULL SHEET' : wall}
                </tspan>
                <tspan x={p.x + p.width / 2} dy="1.2em">
                  {p.status === FULL ? 'L/U CUT' : `${p.width}×${p.height}`}
                </tspan>
              </text>
            ) : (
              small && (
                <text
                  x={p.x + p.width / 2}
                  y={p.y + p.height / 2}
                  fontSize={font * 0.8}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="var(--color-senses-black)"
                >
                  {p.width}×{p.height}
                </text>
              )
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** Each raw sheet's cutting plan, pool by pool, as in the desktop app’s Sheet Plan tab. */
export default function CutPlans({ pools }: { pools: SheetPool[] }) {
  const [poolIndex, setPoolIndex] = useState(0)
  const [sheetIndex, setSheetIndex] = useState(0)
  const pool = pools[Math.min(poolIndex, pools.length - 1)]
  if (!pool || pool.layouts.length === 0) {
    return (
      <EmptyState title="No sheet plans">
        Only walls cut from raw sheets have cutting plans. Custom products are made to size.
      </EmptyState>
    )
  }
  const layouts = pool.layouts
  const si = Math.min(sheetIndex, layouts.length - 1)
  const sheet = layouts[si]
  const fullCut = sheet.placed.some((p) => p.status === FULL)
  const step = (d: number) => setSheetIndex((i) => Math.max(0, Math.min(layouts.length - 1, i + d)))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <label htmlFor="pool" className={labelClass}>
            Material pool
          </label>
          <select
            id="pool"
            value={Math.min(poolIndex, pools.length - 1)}
            onChange={(e) => {
              setPoolIndex(Number(e.target.value))
              setSheetIndex(0)
            }}
            className={inputClass}
          >
            {pools.map((p, i) => (
              <option key={p.key} value={i}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end gap-1">
          <Button variant="secondary" onClick={() => step(-1)} disabled={si === 0} aria-label="Previous sheet">
            ◀
          </Button>
          <div>
            <label htmlFor="sheet-no" className={labelClass}>
              Sheet
            </label>
            <select
              id="sheet-no"
              value={si}
              onChange={(e) => setSheetIndex(Number(e.target.value))}
              className={`${inputClass} w-24`}
            >
              {layouts.map((l, i) => (
                <option key={l.sheet_no} value={i}>
                  {l.sheet_no}
                </option>
              ))}
            </select>
          </div>
          <Button
            variant="secondary"
            onClick={() => step(1)}
            disabled={si >= layouts.length - 1}
            aria-label="Next sheet"
          >
            ▶
          </Button>
        </div>
      </div>

      <section aria-labelledby="sheet-title" className="border border-senses-gray-100 bg-white p-5">
        <h2 id="sheet-title" className="text-lg font-bold">
          Raw sheet #{sheet.sheet_no} ({sheet.width} × {sheet.height} mm) · Owner: {sheet.owner}
        </h2>
        <p className="tabular text-sm text-senses-gray-700" aria-live="polite">
          Sheet {sheet.sheet_no}/{layouts.length} |{' '}
          {fullCut ? 'Full sheet consumed for L/U cut' : `Utilisation: ${fixed(sheet.utilization_pct, 1)}%`} |{' '}
          {sheet.placed.length} pieces placed
        </p>
        <div className="mt-4">
          <SheetDrawing sheet={sheet} />
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-senses-gray-700" aria-label="Legend">
          {Object.entries(STATUS_STYLE).map(([status, s]) => (
            <li key={status} className="flex items-center gap-1.5">
              <StatusSwatch status={status as keyof typeof STATUS_STYLE} /> {s.label}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block size-3 border border-dashed border-senses-gray-300 bg-plan-free"
            />{' '}
            Offcut left over
          </li>
        </ul>

        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium">Pieces on this sheet</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="tabular w-full text-sm">
              <thead className="border-b border-senses-gray-100 text-left text-xs text-senses-gray-500">
                <tr>
                  <th scope="col" className="py-1.5 pr-3">
                    Wall
                  </th>
                  <th scope="col" className="py-1.5 pr-3">
                    Piece (mm)
                  </th>
                  <th scope="col" className="py-1.5 pr-3">
                    Position x, y
                  </th>
                  <th scope="col" className="py-1.5">
                    Source
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-senses-gray-100">
                {sheet.placed.map((p, i) => (
                  <tr key={i}>
                    <td className="py-1.5 pr-3">{p.destination_wall}</td>
                    <td className="py-1.5 pr-3">
                      {p.width}×{p.height}
                    </td>
                    <td className="py-1.5 pr-3">
                      {p.x}, {p.y}
                    </td>
                    <td className="py-1.5">{STATUS_STYLE[p.status].label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </div>
  )
}
