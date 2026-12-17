'use client'

import { SQFT_DIVISOR } from '@/lib/engine/catalog.ts'
import { wallIdentity } from '@/lib/engine/layout.ts'
import { casefold, fixed } from '@/lib/engine/py.ts'
import type { ProjectDoc } from '@/lib/engine/types.ts'
import type { WallResult } from '@/lib/estimate-service'
import { Button } from '@/components/ui/button'
import { useCatalog } from './catalog-context'

function estimateText(result: WallResult | undefined, custom: boolean) {
  if (!result) return '—'
  if (custom) return `${result.panel_count} custom`
  return `${result.panel_count}p / ${result.wall_sheet_count}s${result.reuse_count ? ` (+${result.reuse_count}R)` : ''}`
}

/** The project's walls, as in the desktop app's list, with the per-wall result once calculated. */
export default function WallsTable({
  doc,
  filter,
  results,
  readOnly,
  editingIndex,
  previewIndex,
  selected,
  onSelect,
  onEdit,
  onOpenings,
  onDuplicate,
  onMove,
  onPreview,
}: {
  doc: ProjectDoc
  filter: string
  results: Map<string, WallResult> | null
  readOnly: boolean
  editingIndex: number | null
  previewIndex: number | null
  selected: ReadonlySet<number>
  onSelect: (index: number, on: boolean) => void
  onEdit: (index: number) => void
  onOpenings: (index: number) => void
  onDuplicate: (index: number) => void
  onMove: (index: number, delta: number) => void
  onPreview: (index: number) => void
}) {
  const catalog = useCatalog()
  const q = casefold(filter.trim())
  let gross = 0
  let net = 0
  const rows = doc.walls
    .map((w, index) => ({ w, index }))
    .filter(({ w }) => {
      const searchable = casefold(
        `${w.floor} ${w.room} ${w.reference} ${w.panel_type} ${w.project_color || w.color} ${w.fabric_name}`,
      )
      return !q || searchable.includes(q)
    })
  for (const { w } of rows) {
    const ded = w.deductions.reduce((s, d) => s + d.width * d.height, 0)
    gross += (w.width * w.height) / SQFT_DIVISOR
    net += (w.width * w.height - ded) / SQFT_DIVISOR
  }

  return (
    <div>
      <p className="tabular mb-2 text-sm text-senses-gray-600" aria-live="polite">
        {doc.walls.length} walls | Gross: {fixed(gross, 2)} sq.ft | Net after openings: {fixed(net, 2)} sq.ft
        {q && ` | ${rows.length} shown`}
      </p>
      <div className="overflow-x-auto border border-senses-gray-100 bg-white">
        <table className="w-full min-w-[1100px] text-sm">
          <caption className="sr-only">Project walls</caption>
          <thead className="bg-senses-gray-50 text-left text-xs font-bold tracking-wider text-senses-gray-500 uppercase">
            <tr>
              {!readOnly && (
                <th scope="col" className="w-8 px-3 py-2.5">
                  <span className="sr-only">Select</span>
                </th>
              )}
              <th scope="col" className="px-3 py-2.5">
                Floor / room
              </th>
              <th scope="col" className="px-3 py-2.5">
                Wall ref
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                W × H (mm)
              </th>
              <th scope="col" className="px-3 py-2.5">
                Product
              </th>
              <th scope="col" className="px-3 py-2.5">
                Project colour
              </th>
              <th scope="col" className="px-3 py-2.5">
                Raw size
              </th>
              <th scope="col" className="px-3 py-2.5">
                Layout
              </th>
              <th scope="col" className="px-3 py-2.5">
                Reuse
              </th>
              <th scope="col" className="px-3 py-2.5">
                Openings
              </th>
              <th scope="col" className="px-3 py-2.5">
                Fabric
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                Panels / sheets
              </th>
              <th scope="col" className="px-3 py-2.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-senses-gray-100">
            {rows.map(({ w, index }) => {
              const custom = catalog.isCustom(w.panel_type)
              const reuse = w.reuse_enabled && !catalog.isCara(w.panel_type) && !custom
              const dedArea = w.deductions.reduce((s, d) => s + d.width * d.height, 0)
              const id = wallIdentity(w)
              const highlight =
                index === editingIndex ? 'bg-senses-yellow-10' : index === previewIndex ? 'bg-senses-gray' : ''
              return (
                <tr key={`${index}-${id}`} className={highlight}>
                  {!readOnly && (
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selected.has(index)}
                        onChange={(e) => onSelect(index, e.target.checked)}
                        aria-label={`Select ${w.reference}`}
                        className="size-4 accent-senses-black"
                      />
                    </td>
                  )}
                  <td className="px-3 py-2">
                    {w.floor}
                    <span className="block text-xs text-senses-gray-500">{w.room}</span>
                  </td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => onPreview(index)}
                      className="font-semibold underline-offset-2 hover:underline"
                      aria-label={`Show elevation of ${w.reference}`}
                    >
                      {w.reference}
                    </button>
                    {index === editingIndex && <span className="block text-xs text-senses-gray-600">Editing</span>}
                  </td>
                  <td className="tabular px-3 py-2 text-right whitespace-nowrap">
                    {w.width} × {w.height}
                  </td>
                  <td className="px-3 py-2">{w.panel_type}</td>
                  <td className="px-3 py-2">
                    {w.project_color || w.color || '—'}
                    {w.drawing_color_code && (
                      <span className="block text-xs text-senses-gray-500">
                        {w.drawing_color_code}
                        {w.thickness ? ` · ${w.thickness} mm` : ''}
                      </span>
                    )}
                  </td>
                  <td className="tabular px-3 py-2 whitespace-nowrap">
                    {custom ? 'Custom' : `${w.sheet_width}×${w.sheet_height}`}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{w.method}</td>
                  <td className="px-3 py-2">{reuse ? 'Yes' : 'No'}</td>
                  <td className="tabular px-3 py-2 whitespace-nowrap">
                    {w.deductions.length ? `${w.deductions.length} (${fixed(dedArea / SQFT_DIVISOR, 1)} sf)` : '0'}
                  </td>
                  <td className="max-w-48 px-3 py-2">{w.has_fabric ? w.fabric_name : '—'}</td>
                  <td className="tabular px-3 py-2 text-right whitespace-nowrap">
                    {estimateText(results?.get(id), custom)}
                  </td>
                  <td className="px-2 py-1">
                    <div className="flex justify-end">
                      {!readOnly && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onEdit(index)}
                          aria-label={`Edit ${w.reference}`}
                        >
                          Edit
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onOpenings(index)}
                        aria-label={`Openings in ${w.reference}`}
                      >
                        Openings
                      </Button>
                      {!readOnly && (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onDuplicate(index)}
                            aria-label={`Duplicate ${w.reference}`}
                          >
                            Copy
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onMove(index, -1)}
                            disabled={index === 0}
                            aria-label={`Move ${w.reference} up`}
                          >
                            ↑
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onMove(index, 1)}
                            disabled={index === doc.walls.length - 1}
                            aria-label={`Move ${w.reference} down`}
                          >
                            ↓
                          </Button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
