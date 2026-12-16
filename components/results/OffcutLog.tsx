'use client'

import { useState } from 'react'
import type { ReuseLogEntry } from '@/lib/engine/estimate.ts'
import { inputClass, labelClass } from '@/components/ui/field'
import { STATUS_STYLE, StatusSwatch } from './status'

const FILTERS = [
  'All',
  'Original sheet allocation',
  'Offcut reused from another wall',
  'Offcut reused within same wall',
] as const

/** Where every piece was cut from, as in the desktop app’s Offcut Reuse Log. */
export default function OffcutLog({ log }: { log: ReuseLogEntry[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All')
  const rows = filter === 'All' ? log : log.filter((r) => r.status === filter)
  return (
    <section aria-labelledby="log-h" className="border border-senses-gray-100 bg-white p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="log-h" className="text-lg font-bold">
            Offcut reuse log
          </h2>
          <p className="text-sm text-senses-gray-600">
            {rows.length} of {log.length} pieces shown
          </p>
        </div>
        <div>
          <label htmlFor="log-filter" className={labelClass}>
            Show
          </label>
          <select
            id="log-filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
            className={`${inputClass} w-auto`}
          >
            {FILTERS.map((f) => (
              <option key={f} value={f}>
                {f === 'All' ? 'All pieces' : STATUS_STYLE[f].label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="mt-4 max-h-[70vh] overflow-auto">
        <table className="tabular w-full min-w-[1000px] text-sm">
          <thead className="sticky top-0 bg-white text-left text-xs font-bold tracking-wider text-senses-gray-500 uppercase shadow-[0_1px_0_var(--color-senses-gray-100)]">
            <tr>
              <th scope="col" className="py-2 pr-3">
                Floor
              </th>
              <th scope="col" className="py-2 pr-3">
                Room
              </th>
              <th scope="col" className="py-2 pr-3">
                Product
              </th>
              <th scope="col" className="py-2 pr-3">
                Colour
              </th>
              <th scope="col" className="py-2 pr-3">
                Raw size
              </th>
              <th scope="col" className="py-2 pr-3 text-right">
                Sheet #
              </th>
              <th scope="col" className="py-2 pr-3">
                Source wall
              </th>
              <th scope="col" className="py-2 pr-3">
                Destination wall
              </th>
              <th scope="col" className="py-2 pr-3">
                Piece size
              </th>
              <th scope="col" className="py-2">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-senses-gray-100">
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="py-1.5 pr-3">{r.floor}</td>
                <td className="py-1.5 pr-3">{r.room}</td>
                <td className="py-1.5 pr-3">{r.panel_type}</td>
                <td className="py-1.5 pr-3">{r.color}</td>
                <td className="py-1.5 pr-3">{r.raw_size}</td>
                <td className="py-1.5 pr-3 text-right">{r.sheet}</td>
                <td className="py-1.5 pr-3">{r.source_wall}</td>
                <td className="py-1.5 pr-3">{r.destination_wall}</td>
                <td className="py-1.5 pr-3">{r.panel_size}</td>
                <td className="py-1.5">
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <StatusSwatch status={r.status} /> {STATUS_STYLE[r.status].label}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
