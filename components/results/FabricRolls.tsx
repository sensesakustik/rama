'use client'

import { useState } from 'react'
import { fixed } from '@/lib/engine/py.ts'
import type { FabricRoll } from '@/lib/estimate-service'
import { inputClass, labelClass } from '@/components/ui/field'
import { EmptyState } from '@/components/ui/notice'

/** Fabric cut along each roll. The roll runs left to right; its width is top to bottom. */
export default function FabricRolls({ rolls }: { rolls: FabricRoll[] }) {
  const [index, setIndex] = useState(0)
  const roll = rolls[Math.min(index, rolls.length - 1)]
  if (!roll)
    return (
      <EmptyState title="No fabric in this estimate">
        Walls with fabric wrap, Arcstick, Plush and Fabric Panels show their roll plans here.
      </EmptyState>
    )

  const { summary, details } = roll
  const L = Math.max(summary.length_mm, 1)
  const Wd = Math.max(summary.roll_width, 1)
  const unit = Math.max(L, Wd) / 100
  const font = unit * 2.2
  const pad = unit * 2

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="roll" className={labelClass}>
          Fabric roll
        </label>
        <select
          id="roll"
          value={Math.min(index, rolls.length - 1)}
          onChange={(e) => setIndex(Number(e.target.value))}
          className={inputClass}
        >
          {rolls.map((r, i) => (
            <option key={r.label} value={i}>
              {r.label}
            </option>
          ))}
        </select>
      </div>
      <section aria-labelledby="roll-h" className="border border-senses-gray-100 bg-white p-5">
        <h2 id="roll-h" className="text-lg font-bold">
          Roll width {summary.roll_width} mm × used length {fixed(summary.length_m, 3)} m ({summary.length_mm} mm)
        </h2>
        <p className="tabular text-sm text-senses-gray-700">
          {summary.piece_count} cut pieces | Roll efficiency: {fixed(summary.efficiency_pct, 1)}% | Total:{' '}
          {fixed(summary.length_m, 3)} m
        </p>
        <div className="mt-4 overflow-x-auto">
          <svg
            viewBox={`${-pad} ${-pad} ${L + pad * 2} ${Wd + pad * 2}`}
            className="h-auto w-full min-w-[640px]"
            role="img"
            aria-label={`Fabric roll ${summary.roll_width} mm wide, ${summary.length_mm} mm used, ${summary.piece_count} pieces. The table below lists them.`}
          >
            <rect
              x={0}
              y={0}
              width={L}
              height={Wd}
              fill="var(--color-senses-gray)"
              stroke="var(--color-senses-black)"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
            {details.map((d, i) => {
              const x = d.position_y
              const y = d.position_x
              const w = d.cut_height
              const h = d.cut_width
              return (
                <g key={i}>
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill="var(--color-plan-fabric)"
                    stroke="var(--color-plan-original-line)"
                    strokeWidth={1.4}
                    vectorEffect="non-scaling-stroke"
                  >
                    <title>{`${d.wall}: cut ${d.cut_size} mm for panel ${d.panel_size}`}</title>
                  </rect>
                  {w > unit * 9 && h > unit * 5 && (
                    <text
                      x={x + w / 2}
                      y={y + h / 2}
                      fontSize={font}
                      fontWeight={700}
                      textAnchor="middle"
                      fill="var(--color-senses-black)"
                    >
                      <tspan x={x + w / 2} dy="-0.2em">
                        {d.wall.split(' / ').at(-1)}
                      </tspan>
                      <tspan x={x + w / 2} dy="1.2em">
                        {d.cut_size}
                      </tspan>
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
        </div>
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium">Cut pieces</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="tabular w-full text-sm">
              <thead className="border-b border-senses-gray-100 text-left text-xs text-senses-gray-500">
                <tr>
                  <th scope="col" className="py-1.5 pr-3">
                    Strip
                  </th>
                  <th scope="col" className="py-1.5 pr-3">
                    Wall
                  </th>
                  <th scope="col" className="py-1.5 pr-3">
                    Panel
                  </th>
                  <th scope="col" className="py-1.5 pr-3">
                    Cut size
                  </th>
                  <th scope="col" className="py-1.5">
                    Along roll (mm)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-senses-gray-100">
                {details.map((d, i) => (
                  <tr key={i}>
                    <td className="py-1.5 pr-3">{d.strip}</td>
                    <td className="py-1.5 pr-3">{d.wall}</td>
                    <td className="py-1.5 pr-3">{d.panel_size}</td>
                    <td className="py-1.5 pr-3">{d.cut_size}</td>
                    <td className="py-1.5">{d.position_y}</td>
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
