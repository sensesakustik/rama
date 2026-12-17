'use client'

import { useMemo, useState } from 'react'
import {
  blankWallForm,
  duplicateWall,
  moveWall,
  removeWalls,
  wallToForm,
  type WallFormValues,
} from '@/lib/engine/editor.ts'
import { wallIdentity } from '@/lib/engine/layout.ts'
import type { Deduction, ProjectDoc } from '@/lib/engine/types.ts'
import type { WallResult } from '@/lib/estimate-service'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { inputClass, labelClass } from '@/components/ui/field'
import { EmptyState, Notice } from '@/components/ui/notice'
import DeductionsDialog from './DeductionsDialog'
import WallElevation from './WallElevation'
import WallForm from './WallForm'
import WallsTable from './WallsTable'
import { useCatalog } from './catalog-context'

export default function WallsTab({
  doc,
  readOnly,
  results,
  onChange,
  onOpenMasters,
}: {
  doc: ProjectDoc
  readOnly: boolean
  results: WallResult[] | null
  onChange: (doc: ProjectDoc) => void
  onOpenMasters: () => void
}) {
  const catalog = useCatalog()
  const [form, setForm] = useState<WallFormValues>(() =>
    blankWallForm(catalog, doc, doc.walls.at(-1)?.floor, doc.walls.at(-1)?.room),
  )
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [previewIndex, setPreviewIndex] = useState<number | null>(doc.walls.length ? 0 : null)
  const [openingsIndex, setOpeningsIndex] = useState<number | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [filter, setFilter] = useState('')
  const [message, setMessage] = useState<string | null>(null)

  const resultMap = useMemo(() => (results ? new Map(results.map((r) => [r.identity, r])) : null), [results])
  const preview = previewIndex !== null ? doc.walls[previewIndex] : undefined

  // Walls move around; indexes kept in state must follow them.
  function commit(next: ProjectDoc, msg: string | null = null) {
    onChange(next)
    setMessage(msg)
  }

  function edit(index: number) {
    setEditingIndex(index)
    setPreviewIndex(index)
    setForm(wallToForm(catalog, doc.walls[index], doc))
    setMessage(null)
    document.getElementById('wall-form')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  function cancelEdit() {
    setEditingIndex(null)
    setForm(blankWallForm(catalog, doc, form.floor, form.room))
  }

  function move(index: number, delta: number) {
    const j = index + delta
    commit(moveWall(doc, index, delta))
    const follow = (i: number | null) => (i === index ? j : i === j ? index : i)
    setEditingIndex(follow)
    setPreviewIndex(follow)
    setSelected(new Set([...selected].map((i) => follow(i)!)))
  }

  function duplicate(index: number) {
    const next = duplicateWall(doc, index)
    commit(next, `Copied ${doc.walls[index].reference} as ${next.walls[index + 1].reference}.`)
    const shift = (i: number | null) => (i !== null && i > index ? i + 1 : i)
    setEditingIndex(shift)
    setPreviewIndex(index + 1)
    setSelected(new Set([...selected].map((i) => shift(i)!)))
  }

  function removeSelected() {
    const drop = [...selected]
    const next = removeWalls(doc, drop)
    commit(next, `Removed ${drop.length} wall${drop.length === 1 ? '' : 's'}.`)
    const remap = (i: number | null) => (i === null || selected.has(i) ? null : i - drop.filter((d) => d < i).length)
    if (editingIndex !== null && selected.has(editingIndex)) cancelEdit()
    else setEditingIndex(remap)
    setPreviewIndex((p) => remap(p) ?? (next.walls.length ? 0 : null))
    setSelected(new Set())
    setConfirmRemove(false)
  }

  function saveOpenings(deductions: Deduction[]) {
    if (openingsIndex === null) return
    const walls = [...doc.walls]
    walls[openingsIndex] = { ...walls[openingsIndex], deductions }
    commit({ ...doc, walls }, `Saved openings for ${walls[openingsIndex].reference}.`)
    setPreviewIndex(openingsIndex)
    setOpeningsIndex(null)
  }

  return (
    <div className={readOnly ? '' : 'grid items-start gap-6 xl:grid-cols-[360px_minmax(0,1fr)]'}>
      {!readOnly && (
        <section id="wall-form" className="scroll-mt-4 border border-senses-gray-100 bg-white p-5 xl:sticky xl:top-4">
          <WallForm
            doc={doc}
            values={form}
            editingIndex={editingIndex}
            onValues={setForm}
            onCancelEdit={cancelEdit}
            onOpenMasters={onOpenMasters}
            onSaved={(next, msg) => {
              const newIndex = editingIndex ?? next.walls.length - 1
              commit(next, msg)
              setPreviewIndex(newIndex)
              setEditingIndex(null)
            }}
          />
        </section>
      )}

      <div className="min-w-0 space-y-6">
        {message && <Notice tone="success">{message}</Notice>}
        {doc.walls.length === 0 ? (
          <EmptyState title="No walls yet">
            {readOnly
              ? 'Nobody has added walls to this project yet.'
              : 'Add drawing codes under Colours & fabrics, then enter each wall with the form. Floors and rooms are created as you type them.'}
          </EmptyState>
        ) : (
          <section aria-labelledby="walls-heading">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <h2 id="walls-heading" className="text-lg font-bold">
                Walls
              </h2>
              <div className="flex flex-wrap items-end gap-2">
                {!readOnly && selected.size > 0 && (
                  <Button variant="danger" size="sm" onClick={() => setConfirmRemove(true)}>
                    Remove {selected.size} selected
                  </Button>
                )}
                <div>
                  <label htmlFor="wall-filter" className={labelClass}>
                    Filter
                  </label>
                  <input
                    id="wall-filter"
                    type="search"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Floor, room, ref, product, colour…"
                    className={`${inputClass} w-64`}
                  />
                </div>
              </div>
            </div>
            <WallsTable
              doc={doc}
              filter={filter}
              results={resultMap}
              readOnly={readOnly}
              editingIndex={editingIndex}
              previewIndex={previewIndex}
              selected={selected}
              onSelect={(i, on) => {
                const next = new Set(selected)
                if (on) next.add(i)
                else next.delete(i)
                setSelected(next)
              }}
              onEdit={edit}
              onOpenings={setOpeningsIndex}
              onDuplicate={duplicate}
              onMove={move}
              onPreview={setPreviewIndex}
            />
            {!results && (
              <p className="mt-2 text-xs text-senses-gray-500">
                Panels / sheets fill in when you calculate the estimate.
              </p>
            )}
          </section>
        )}

        {doc.walls.length > 0 && (
          <section aria-labelledby="elevation-heading" className="border border-senses-gray-100 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <h2 id="elevation-heading" className="text-lg font-bold">
                Wall elevation
              </h2>
              <div>
                <label htmlFor="elevation-wall" className="sr-only">
                  Wall to show
                </label>
                <select
                  id="elevation-wall"
                  value={previewIndex ?? ''}
                  onChange={(e) => setPreviewIndex(Number(e.target.value))}
                  className={`${inputClass} w-auto max-w-full`}
                >
                  {doc.walls.map((w, i) => (
                    <option key={i} value={i}>
                      {wallIdentity(w)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {preview ? (
              <WallElevation wall={preview} />
            ) : (
              <p className="text-sm text-senses-gray-600">Choose a wall to see its bays, rows and openings.</p>
            )}
          </section>
        )}
      </div>

      <DeductionsDialog
        wall={openingsIndex !== null ? doc.walls[openingsIndex] : null}
        readOnly={readOnly}
        onClose={() => setOpeningsIndex(null)}
        onSave={saveOpenings}
      />
      <Dialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title={`Remove ${selected.size} wall${selected.size === 1 ? '' : 's'}?`}
        size="sm"
      >
        <ul className="max-h-48 list-inside list-disc overflow-y-auto text-sm text-senses-gray-700">
          {[...selected]
            .sort((a, b) => a - b)
            .map((i) => (
              <li key={i}>{doc.walls[i] ? wallIdentity(doc.walls[i]) : ''}</li>
            ))}
        </ul>
        <p className="mt-3 text-sm text-senses-gray-600">
          Their openings are removed too. Nothing is saved until you press Save.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmRemove(false)}>
            Keep walls
          </Button>
          <Button variant="danger" onClick={removeSelected}>
            Remove
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
