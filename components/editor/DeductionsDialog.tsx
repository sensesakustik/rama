'use client'

import { useState, type FormEvent } from 'react'
import { SQFT_DIVISOR } from '@/lib/engine/catalog.ts'
import { readDeduction, type DeductionFormValues } from '@/lib/engine/editor.ts'
import { validateDeductions } from '@/lib/engine/layout.ts'
import { fixed } from '@/lib/engine/py.ts'
import { EstimateError, type Deduction, type Wall } from '@/lib/engine/types.ts'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, TextInput } from '@/components/ui/field'
import { Notice } from '@/components/ui/notice'
import WallElevation from './WallElevation'

const BLANK: DeductionFormValues = { name: '', width: '', height: '', left: '0', bottom: '0' }

/** Openings (doors, windows, switchboards…) cut out of one wall. Changes apply when you press Save. */
export default function DeductionsDialog({
  wall,
  readOnly,
  onClose,
  onSave,
}: {
  wall: Wall | null
  readOnly: boolean
  onClose: () => void
  onSave: (deductions: Deduction[]) => void
}) {
  return (
    <Dialog
      open={wall !== null}
      onClose={onClose}
      size="xl"
      title={wall ? `Openings — ${wall.reference}` : 'Openings'}
      description={
        wall
          ? `${wall.floor} / ${wall.room} / ${wall.reference} • Wall ${wall.width} × ${wall.height} mm (${wall.panel_type})`
          : undefined
      }
    >
      {wall && (
        <DeductionsEditor
          key={`${wall.floor}/${wall.room}/${wall.reference}`}
          wall={wall}
          readOnly={readOnly}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </Dialog>
  )
}

function DeductionsEditor({
  wall,
  readOnly,
  onClose,
  onSave,
}: {
  wall: Wall
  readOnly: boolean
  onClose: () => void
  onSave: (deductions: Deduction[]) => void
}) {
  const [working, setWorking] = useState<Deduction[]>(() => wall.deductions.map((d) => ({ ...d })))
  const [selected, setSelected] = useState<number | null>(null)
  const [form, setForm] = useState<DeductionFormValues>(BLANK)
  const [error, setError] = useState<string | null>(null)

  const gross = (wall.width * wall.height) / SQFT_DIVISOR
  const deducted = working.reduce((s, d) => s + d.width * d.height, 0) / SQFT_DIVISOR
  const changed = JSON.stringify(working) !== JSON.stringify(wall.deductions)

  function apply(candidate: Deduction[]) {
    validateDeductions(wall, candidate)
    setWorking(candidate)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      const d = readDeduction(form)
      if (selected === null) {
        apply([...working, d])
        setForm(BLANK)
      } else {
        apply(working.map((x, i) => (i === selected ? d : x)))
      }
    } catch (err) {
      if (err instanceof EstimateError) setError(err.message)
      else throw err
    }
  }

  function pick(i: number) {
    setError(null)
    if (selected === i) {
      setSelected(null)
      setForm(BLANK)
      return
    }
    const d = working[i]
    setSelected(i)
    setForm({
      name: d.name,
      width: String(d.width),
      height: String(d.height),
      left: String(d.left),
      bottom: String(d.bottom),
    })
  }

  function remove(i: number) {
    setWorking(working.filter((_, j) => j !== i))
    setSelected(null)
    setForm(BLANK)
  }

  const setField = (k: keyof DeductionFormValues) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value })

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <div className="min-w-0 space-y-4">
        {working.length === 0 ? (
          <p className="border border-dashed border-senses-gray-200 px-4 py-6 text-center text-sm text-senses-gray-600">
            No openings. The whole wall gets panels.
          </p>
        ) : (
          <div className="overflow-x-auto border border-senses-gray-100">
            <table className="w-full text-sm">
              <caption className="sr-only">Openings in {wall.reference}</caption>
              <thead className="bg-senses-gray-50 text-left text-xs text-senses-gray-500">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Name
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    W × H
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    From left
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    From bottom
                  </th>
                  {!readOnly && (
                    <th scope="col" className="px-3 py-2">
                      <span className="sr-only">Actions</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="tabular divide-y divide-senses-gray-100">
                {working.map((d, i) => (
                  <tr key={i} className={selected === i ? 'bg-senses-yellow-10' : ''}>
                    <td className="px-3 py-2 font-medium">{d.name}</td>
                    <td className="px-3 py-2 text-right">
                      {d.width} × {d.height}
                    </td>
                    <td className="px-3 py-2 text-right">{d.left}</td>
                    <td className="px-3 py-2 text-right">{d.bottom}</td>
                    {!readOnly && (
                      <td className="px-2 py-1 text-right whitespace-nowrap">
                        <Button variant="ghost" size="sm" onClick={() => pick(i)} aria-pressed={selected === i}>
                          {selected === i ? 'Stop editing' : 'Edit'}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => remove(i)} aria-label={`Remove ${d.name}`}>
                          Remove
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="tabular text-sm text-senses-gray-700">
          Gross: {fixed(gross, 2)} sq.ft | Openings: {fixed(deducted, 2)} sq.ft |{' '}
          <strong>Net laid area: {fixed(gross - deducted, 2)} sq.ft</strong>
        </p>

        {!readOnly && (
          <form onSubmit={submit} noValidate className="space-y-3 border-t border-senses-gray-100 pt-4">
            <h3 className="font-bold">{selected === null ? 'Add an opening' : `Change ${working[selected]?.name}`}</h3>
            <Field label="Name">
              {(id) => (
                <TextInput
                  id={id}
                  value={form.name}
                  onChange={setField('name')}
                  placeholder="e.g. Door 1"
                  maxLength={100}
                />
              )}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Width (mm)">
                {(id) => <TextInput id={id} inputMode="numeric" value={form.width} onChange={setField('width')} />}
              </Field>
              <Field label="Height (mm)">
                {(id) => <TextInput id={id} inputMode="numeric" value={form.height} onChange={setField('height')} />}
              </Field>
              <Field label="From left (mm)">
                {(id) => <TextInput id={id} inputMode="numeric" value={form.left} onChange={setField('left')} />}
              </Field>
              <Field label="From bottom (mm)">
                {(id) => <TextInput id={id} inputMode="numeric" value={form.bottom} onChange={setField('bottom')} />}
              </Field>
            </div>
            {error && <Notice tone="error">{error}</Notice>}
            <Button type="submit" variant="secondary">
              {selected === null ? 'Add opening' : 'Update opening'}
            </Button>
          </form>
        )}
      </div>

      <div className="min-w-0">
        <p className="mb-2 text-xs font-bold tracking-widest text-senses-gray-500 uppercase">Live preview</p>
        <WallElevation wall={{ ...wall, deductions: working }} />
        <div className="mt-6 flex justify-end gap-2">
          {readOnly ? (
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={onClose}>
                {changed ? 'Discard changes' : 'Close'}
              </Button>
              <Button onClick={() => onSave(working)} disabled={!changed}>
                Save openings
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
