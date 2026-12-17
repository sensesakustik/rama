'use client'

import { useId, useState, type FormEvent } from 'react'
import { removeColorline, upsertColorline, type ColorlineFormValues } from '@/lib/engine/editor.ts'
import { casefold } from '@/lib/engine/py.ts'
import { EstimateError, type ProjectDoc } from '@/lib/engine/types.ts'
import { Button } from '@/components/ui/button'
import { Field, TextInput } from '@/components/ui/field'
import { Notice } from '@/components/ui/notice'
import { useCatalog } from './catalog-context'

const BLANK: ColorlineFormValues = { drawing_code: '', thickness: '', project_color: '', colorline_name: '' }

/** Drawing codes on the client's drawings, each mapped to a project colour, thickness and Senses colour. */
export default function ColorlineMaster({
  doc,
  readOnly,
  onChange,
}: {
  doc: ProjectDoc
  readOnly: boolean
  onChange: (doc: ProjectDoc) => void
}) {
  const uid = useId()
  const catalog = useCatalog()
  const [form, setForm] = useState<ColorlineFormValues>(BLANK)
  const [status, setStatus] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)

  const usage = (code: string) => doc.walls.filter((w) => casefold(w.drawing_color_code) === casefold(code)).length
  const existing = doc.colorline_mappings.find((m) => casefold(m.drawing_code) === casefold(form.drawing_code.trim()))
  const match = catalog.colours.find((c) => casefold(c.name) === casefold(form.colorline_name.trim()))
  const series = match && (match.series === match.group ? match.group : `${match.group} · ${match.series}`)

  function submit(e: FormEvent) {
    e.preventDefault()
    try {
      const { doc: next, record, updated } = upsertColorline(catalog, doc, form)
      onChange(next)
      const walls = usage(record.drawing_code)
      setStatus({
        tone: 'success',
        text: updated
          ? `Updated ${record.drawing_code}${walls ? ` and the ${walls} wall${walls === 1 ? '' : 's'} using it` : ''}.`
          : `Added ${record.drawing_code}.`,
      })
      setForm({ ...BLANK, thickness: record.thickness })
    } catch (err) {
      if (err instanceof EstimateError) setStatus({ tone: 'error', text: err.message })
      else throw err
    }
  }

  function remove(code: string) {
    try {
      onChange(removeColorline(doc, code))
      setStatus({ tone: 'success', text: `Removed ${code}.` })
    } catch (err) {
      if (err instanceof EstimateError) setStatus({ tone: 'error', text: err.message })
      else throw err
    }
  }

  const set = (k: keyof ColorlineFormValues) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setStatus(null)
    setForm({ ...form, [k]: e.target.value })
  }

  return (
    <section aria-labelledby={`${uid}-h`} className="border border-senses-gray-100 bg-white p-5">
      <h2 id={`${uid}-h`} className="text-lg font-bold">
        Colorline Master
      </h2>
      <p className="mt-1 text-sm text-senses-gray-600">
        Each drawing code on the client’s drawing, with its board thickness and the Senses colour it’s made in. Walls
        pick their colour from this list.
      </p>

      {!readOnly && (
        <form
          onSubmit={submit}
          noValidate
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_0.6fr_1.2fr_1.2fr_auto] lg:items-end"
        >
          <Field label="Drawing code">
            {(id) => (
              <TextInput
                id={id}
                value={form.drawing_code}
                onChange={set('drawing_code')}
                placeholder="e.g. AP-01"
                maxLength={60}
              />
            )}
          </Field>
          <Field label="Thickness (mm)">
            {(id) => <TextInput id={id} inputMode="decimal" value={form.thickness} onChange={set('thickness')} />}
          </Field>
          <Field label="Project colour">
            {(id) => (
              <TextInput
                id={id}
                value={form.project_color}
                onChange={set('project_color')}
                placeholder="As named on the drawing"
                maxLength={100}
              />
            )}
          </Field>
          <Field label="Senses colour" hint={series ? `${series}` : 'Optional. Start typing to see colours.'}>
            {(id, hint) => (
              <>
                <TextInput
                  id={id}
                  aria-describedby={hint}
                  list={`${uid}-colours`}
                  value={form.colorline_name}
                  onChange={set('colorline_name')}
                />
                <datalist id={`${uid}-colours`}>
                  {catalog.colours.map((c) => (
                    <option key={`${c.group}-${c.series}-${c.name}`} value={c.name}>
                      {c.series === c.group ? c.group : `${c.group} · ${c.series}`}
                    </option>
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Button type="submit" className="lg:mb-[1.15rem]">
            {existing ? `Update ${existing.drawing_code}` : 'Add code'}
          </Button>
        </form>
      )}
      {status && (
        <Notice tone={status.tone} className="mt-3">
          {status.text}
        </Notice>
      )}

      {doc.colorline_mappings.length === 0 ? (
        <p className="mt-4 border border-dashed border-senses-gray-200 px-4 py-6 text-center text-sm text-senses-gray-600">
          No drawing codes yet.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto border border-senses-gray-100">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-senses-gray-50 text-left text-xs font-bold tracking-wider text-senses-gray-500 uppercase">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Drawing code
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Thickness
                </th>
                <th scope="col" className="px-3 py-2">
                  Project colour
                </th>
                <th scope="col" className="px-3 py-2">
                  Series
                </th>
                <th scope="col" className="px-3 py-2">
                  Senses colour
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Walls
                </th>
                {!readOnly && (
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-senses-gray-100">
              {doc.colorline_mappings.map((m) => (
                <tr key={m.drawing_code}>
                  <td className="px-3 py-2 font-semibold">{m.drawing_code}</td>
                  <td className="tabular px-3 py-2 text-right">{m.thickness} mm</td>
                  <td className="px-3 py-2">{m.project_color}</td>
                  <td className="px-3 py-2 text-senses-gray-600">{m.series || '—'}</td>
                  <td className="px-3 py-2">{m.colorline_name || '—'}</td>
                  <td className="tabular px-3 py-2 text-right">{usage(m.drawing_code)}</td>
                  {!readOnly && (
                    <td className="px-2 py-1 text-right whitespace-nowrap">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setStatus(null)
                          setForm({
                            drawing_code: m.drawing_code,
                            thickness: m.thickness,
                            project_color: m.project_color,
                            colorline_name: m.colorline_name,
                          })
                        }}
                        aria-label={`Edit ${m.drawing_code}`}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => remove(m.drawing_code)}
                        aria-label={`Remove ${m.drawing_code}`}
                      >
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
    </section>
  )
}
