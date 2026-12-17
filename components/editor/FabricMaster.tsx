'use client'

import { useId, useMemo, useState, type FormEvent } from 'react'
import { fabricDisplay, parseFabricName } from '@/lib/engine/catalog.ts'
import { removeFabric, upsertFabric, type FabricFormValues } from '@/lib/engine/editor.ts'
import { EstimateError, type ProjectDoc } from '@/lib/engine/types.ts'
import { Button } from '@/components/ui/button'
import { Field, Select, TextInput, inputClass, labelClass } from '@/components/ui/field'
import { Notice } from '@/components/ui/notice'
import { useCatalog } from './catalog-context'

const BLANK: FabricFormValues = {
  category: '',
  heading: '',
  item: '',
  roll_width: '',
  drawing_code: '',
  project_color: '',
}

/** Fabrics used in this project and the roll width each comes in. */
export default function FabricMaster({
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
  const fabrics = catalog.fabrics
  const categories = useMemo(() => Object.keys(fabrics), [fabrics])
  const allFabrics = useMemo(
    () =>
      categories.flatMap((c) =>
        Object.entries(fabrics[c]).flatMap(([h, items]) => items.map((i) => fabricDisplay(c, h, i))),
      ),
    [fabrics, categories],
  )
  const [form, setForm] = useState<FabricFormValues>(() => ({ ...BLANK, category: categories[0] ?? '' }))
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)

  const headings = Object.keys(fabrics[form.category] ?? {})
  const items = fabrics[form.category]?.[form.heading] ?? []
  const names = useMemo(() => Object.keys(doc.fabric_master), [doc.fabric_master])
  const meta = (name: string) => doc.fabric_color_mappings.find((m) => m.fabric_name === name)
  const usage = (name: string) => doc.walls.filter((w) => w.has_fabric && w.fabric_name === name).length

  function update(patch: Partial<FabricFormValues>) {
    setStatus(null)
    setForm((f) => ({ ...f, ...patch }))
  }

  function pickFromSearch(value: string) {
    setSearch(value)
    if (!allFabrics.includes(value)) return
    const p = parseFabricName(value)
    update({ category: p.category, heading: p.heading, item: p.item })
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    try {
      const { doc: next, name } = upsertFabric(doc, form)
      const replaced = name in doc.fabric_master
      onChange(next)
      setStatus({ tone: 'success', text: replaced ? `Updated ${name}.` : `Added ${name}.` })
      setForm({ ...BLANK, category: form.category, heading: form.heading, roll_width: form.roll_width })
      setSearch('')
    } catch (err) {
      if (err instanceof EstimateError) setStatus({ tone: 'error', text: err.message })
      else throw err
    }
  }

  function remove(name: string) {
    try {
      onChange(removeFabric(doc, name))
      setStatus({ tone: 'success', text: `Removed ${name}.` })
    } catch (err) {
      if (err instanceof EstimateError) setStatus({ tone: 'error', text: err.message })
      else throw err
    }
  }

  function edit(name: string) {
    const p = parseFabricName(name)
    const m = meta(name)
    setStatus(null)
    setSearch('')
    if (p.legacy) {
      setStatus({
        tone: 'error',
        text: `${name} was added before the fabric catalogue. Remove it and add the matching catalogue fabric instead.`,
      })
      return
    }
    setForm({
      category: p.category,
      heading: p.heading,
      item: p.item,
      roll_width: String(doc.fabric_master[name]),
      drawing_code: m?.drawing_code ?? '',
      project_color: m?.project_color ?? '',
    })
  }

  return (
    <section aria-labelledby={`${uid}-h`} className="border border-senses-gray-100 bg-white p-5">
      <h2 id={`${uid}-h`} className="text-lg font-bold">
        Fabric Master
      </h2>
      <p className="mt-1 text-sm text-senses-gray-600">
        Fabrics for wrapped panels, Arcstick and Plush, with the roll width used to plan the fabric cuts.
      </p>

      {!readOnly && (
        <form onSubmit={submit} noValidate className="mt-4 space-y-3">
          <div>
            <label htmlFor={`${uid}-search`} className={labelClass}>
              Search all fabrics
            </label>
            <input
              id={`${uid}-search`}
              list={`${uid}-all`}
              value={search}
              onChange={(e) => pickFromSearch(e.target.value)}
              placeholder="Type a code or name, e.g. Quartz 501"
              className={`${inputClass} sm:max-w-md`}
            />
            <datalist id={`${uid}-all`}>
              {allFabrics.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Category">
              {(id) => (
                <Select
                  id={id}
                  value={form.category}
                  onChange={(e) => update({ category: e.target.value, heading: '', item: '' })}
                >
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Fabric">
              {(id) => (
                <Select id={id} value={form.heading} onChange={(e) => update({ heading: e.target.value, item: '' })}>
                  <option value="">Choose</option>
                  {headings.map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Code / name">
              {(id) => (
                <Select
                  id={id}
                  value={form.item}
                  onChange={(e) => update({ item: e.target.value })}
                  disabled={!form.heading}
                >
                  <option value="">Choose</option>
                  {items.map((i) => (
                    <option key={i}>{i}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Roll width (mm)">
              {(id) => (
                <TextInput
                  id={id}
                  inputMode="numeric"
                  value={form.roll_width}
                  onChange={(e) => update({ roll_width: e.target.value })}
                  placeholder="e.g. 1400"
                />
              )}
            </Field>
            <Field label="Drawing code" hint="Optional">
              {(id, h) => (
                <TextInput
                  id={id}
                  aria-describedby={h}
                  value={form.drawing_code}
                  onChange={(e) => update({ drawing_code: e.target.value })}
                  maxLength={60}
                />
              )}
            </Field>
            <Field label="Project colour" hint="Optional">
              {(id, h) => (
                <TextInput
                  id={id}
                  aria-describedby={h}
                  value={form.project_color}
                  onChange={(e) => update({ project_color: e.target.value })}
                  maxLength={100}
                />
              )}
            </Field>
            <div className="flex items-start sm:col-span-2 lg:pt-[1.4rem]">
              <Button type="submit">Save fabric</Button>
            </div>
          </div>
        </form>
      )}
      {status && (
        <Notice tone={status.tone} className="mt-3">
          {status.text}
        </Notice>
      )}

      {names.length === 0 ? (
        <p className="mt-4 border border-dashed border-senses-gray-200 px-4 py-6 text-center text-sm text-senses-gray-600">
          No fabrics yet.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto border border-senses-gray-100">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-senses-gray-50 text-left text-xs font-bold tracking-wider text-senses-gray-500 uppercase">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Category
                </th>
                <th scope="col" className="px-3 py-2">
                  Fabric
                </th>
                <th scope="col" className="px-3 py-2">
                  Code / name
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Roll width
                </th>
                <th scope="col" className="px-3 py-2">
                  Drawing code
                </th>
                <th scope="col" className="px-3 py-2">
                  Project colour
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
              {names.map((name) => {
                const p = parseFabricName(name)
                const m = meta(name)
                return (
                  <tr key={name}>
                    <td className="px-3 py-2">{p.category}</td>
                    <td className="px-3 py-2">{p.heading}</td>
                    <td className="px-3 py-2 font-semibold">{p.item}</td>
                    <td className="tabular px-3 py-2 text-right">{doc.fabric_master[name]} mm</td>
                    <td className="px-3 py-2">{m?.drawing_code || '—'}</td>
                    <td className="px-3 py-2">{m?.project_color || '—'}</td>
                    <td className="tabular px-3 py-2 text-right">{usage(name)}</td>
                    {!readOnly && (
                      <td className="px-2 py-1 text-right whitespace-nowrap">
                        <Button variant="ghost" size="sm" onClick={() => edit(name)} aria-label={`Edit ${name}`}>
                          Edit
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => remove(name)} aria-label={`Remove ${name}`}>
                          Remove
                        </Button>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
