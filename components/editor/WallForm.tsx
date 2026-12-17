'use client'

import { useId, useRef, useState, type FormEvent } from 'react'
import {
  applyProductRules,
  blankWallForm,
  floorNames,
  productHint,
  productRules,
  projectColorOptions,
  roomNames,
  saveWall,
  type WallFormValues,
} from '@/lib/engine/editor.ts'
import { casefold } from '@/lib/engine/py.ts'
import { EstimateError, type ProjectDoc } from '@/lib/engine/types.ts'
import { Button } from '@/components/ui/button'
import { Field, Segmented, Select, TextInput } from '@/components/ui/field'
import { Notice } from '@/components/ui/notice'
import { useCatalog } from './catalog-context'

const YES_NO = [
  { value: 'Yes', label: 'Yes' },
  { value: 'No', label: 'No' },
] as const

const METHODS = [
  { value: 'Equal Division', label: 'Equal division' },
  { value: 'Continuous Layout', label: 'Continuous' },
] as const

export default function WallForm({
  doc,
  values,
  editingIndex,
  onValues,
  onSaved,
  onCancelEdit,
  onOpenMasters,
}: {
  doc: ProjectDoc
  values: WallFormValues
  editingIndex: number | null
  onValues: (values: WallFormValues) => void
  onSaved: (doc: ProjectDoc, message: string) => void
  onCancelEdit: () => void
  onOpenMasters: () => void
}) {
  const uid = useId()
  const refInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const editing = editingIndex !== null
  const catalog = useCatalog()
  const rules = productRules(catalog, values.panel_type, values.size)
  const categories = [...new Set(catalog.wallProducts.map((p) => p.category))]
  const knownProduct = catalog.wallProducts.some((p) => p.name === values.panel_type)
  const colorOptions = projectColorOptions(doc)
  const fabricOptions = Object.keys(doc.fabric_master).sort((a, b) => casefold(a).localeCompare(casefold(b)))
  const sticky = { method: doc.current_method, reuse: doc.reuse }

  function set<K extends keyof WallFormValues>(key: K, value: WallFormValues[K]) {
    setError(null)
    const next = { ...values, [key]: value }
    onValues(key === 'panel_type' || key === 'fabric' ? applyProductRules(catalog, next, sticky, editing) : next)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    try {
      let next = saveWall(catalog, doc, values, editingIndex)
      if (!editing) {
        next = {
          ...next,
          current_method: rules.methodLocked ? next.current_method : values.method,
          reuse: rules.reuseLocked ? next.reuse : values.reuse,
        }
      }
      const ref = values.reference.trim()
      onSaved(next, editing ? `Saved changes to ${ref}.` : `Added ${ref}. Enter the next wall.`)
      if (editing) onValues(blankWallForm(catalog, next, values.floor, values.room))
      else onValues({ ...values, reference: '', width: '', height: '' })
      refInput.current?.focus()
    } catch (err) {
      if (err instanceof EstimateError) setError(err.message)
      else throw err
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" aria-labelledby={`${uid}-title`} noValidate>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={`${uid}-title`} className="text-lg font-bold">
          {editing ? `Edit wall ${doc.walls[editingIndex]?.reference ?? ''}` : 'Add a wall'}
        </h2>
        {editing && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="text-sm text-senses-gray-600 underline hover:text-senses-black"
          >
            Cancel edit
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Floor">
          {(id) => (
            <>
              <TextInput
                id={id}
                list={`${uid}-floors`}
                value={values.floor}
                onChange={(e) => set('floor', e.target.value)}
                maxLength={100}
              />
              <datalist id={`${uid}-floors`}>
                {floorNames(doc).map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field label="Room">
          {(id) => (
            <>
              <TextInput
                id={id}
                list={`${uid}-rooms`}
                value={values.room}
                onChange={(e) => set('room', e.target.value)}
                maxLength={100}
              />
              <datalist id={`${uid}-rooms`}>
                {roomNames(doc, values.floor).map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field label="Wall ref" className="col-span-2" hint="As marked on the drawing, e.g. W1 or North wall.">
          {(id, hint) => (
            <TextInput
              ref={refInput}
              id={id}
              aria-describedby={hint}
              value={values.reference}
              onChange={(e) => set('reference', e.target.value)}
              maxLength={100}
            />
          )}
        </Field>
        <Field label="Width (mm)">
          {(id) => (
            <TextInput
              id={id}
              inputMode="numeric"
              value={values.width}
              onChange={(e) => set('width', e.target.value)}
              className="tabular"
            />
          )}
        </Field>
        <Field label="Height (mm)">
          {(id) => (
            <TextInput
              id={id}
              inputMode="numeric"
              value={values.height}
              onChange={(e) => set('height', e.target.value)}
              className="tabular"
            />
          )}
        </Field>
      </div>

      <div className="space-y-3 border-t border-senses-gray-100 pt-4">
        <Field label="Product">
          {(id) => (
            <Select id={id} value={values.panel_type} onChange={(e) => set('panel_type', e.target.value)}>
              {!knownProduct && <option value={values.panel_type}>{values.panel_type} (not in catalogue)</option>}
              {categories.map((category) => (
                <optgroup key={category} label={category}>
                  {catalog.wallProducts
                    .filter((p) => p.category === category)
                    .map((p) => (
                      <option key={p.name}>{p.name}</option>
                    ))}
                </optgroup>
              ))}
            </Select>
          )}
        </Field>
        {rules.showColorAndSize && (
          <>
            <Field
              label="Project colour"
              hint={
                colorOptions.length === 0 ? (
                  <>
                    No colours yet.{' '}
                    <button type="button" onClick={onOpenMasters} className="font-medium text-senses-black underline">
                      Add drawing codes
                    </button>{' '}
                    first.
                  </>
                ) : undefined
              }
            >
              {(id, hint) => (
                <Select
                  id={id}
                  aria-describedby={hint}
                  value={values.color}
                  onChange={(e) => set('color', e.target.value)}
                >
                  <option value="">Choose a colour</option>
                  {values.color && !colorOptions.includes(values.color) && (
                    <option value={values.color}>{values.color}</option>
                  )}
                  {colorOptions.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Raw sheet size (mm)">
              {(id) => (
                <Select id={id} value={values.size} onChange={(e) => set('size', e.target.value)}>
                  {!rules.sizes.includes(values.size) && (
                    <option value={values.size}>{values.size} (not offered for this product)</option>
                  )}
                  {rules.sizes.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </Select>
              )}
            </Field>
            {rules.showCustomSize && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Sheet width">
                  {(id) => (
                    <TextInput
                      id={id}
                      inputMode="numeric"
                      value={values.custom_width}
                      onChange={(e) => set('custom_width', e.target.value)}
                    />
                  )}
                </Field>
                <Field label="Sheet height">
                  {(id) => (
                    <TextInput
                      id={id}
                      inputMode="numeric"
                      value={values.custom_height}
                      onChange={(e) => set('custom_height', e.target.value)}
                    />
                  )}
                </Field>
              </div>
            )}
          </>
        )}

        <Segmented
          name={`${uid}-method`}
          legend="Layout"
          value={values.method}
          options={METHODS}
          disabled={rules.methodLocked}
          onChange={(v) => set('method', v)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Segmented
            name={`${uid}-reuse`}
            legend="Reuse offcuts"
            value={values.reuse}
            options={YES_NO}
            disabled={rules.reuseLocked}
            onChange={(v) => set('reuse', v)}
          />
          <Segmented
            name={`${uid}-fabric`}
            legend="Fabric wrap"
            value={values.fabric}
            options={YES_NO}
            disabled={rules.fabricLocked}
            onChange={(v) => set('fabric', v)}
          />
        </div>
        {values.fabric === 'Yes' && (
          <Field
            label="Fabric"
            hint={
              fabricOptions.length === 0 ? (
                <>
                  No fabrics yet.{' '}
                  <button type="button" onClick={onOpenMasters} className="font-medium text-senses-black underline">
                    Add a fabric
                  </button>{' '}
                  first.
                </>
              ) : undefined
            }
          >
            {(id, hint) => (
              <Select
                id={id}
                aria-describedby={hint}
                value={values.fabric_name}
                onChange={(e) => set('fabric_name', e.target.value)}
              >
                <option value="">Choose a fabric</option>
                {fabricOptions.map((f) => (
                  <option key={f} value={f}>
                    {f} ({doc.fabric_master[f]} mm roll)
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <p className="bg-senses-gray-50 px-3 py-2 text-xs text-senses-gray-700">
          {productHint(catalog, values.panel_type)}
        </p>
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1">
          {editing ? 'Save wall' : 'Add wall'}
        </Button>
        {!editing && (
          <Button variant="secondary" onClick={() => onValues(blankWallForm(catalog, doc, values.floor, values.room))}>
            Clear
          </Button>
        )}
      </div>
    </form>
  )
}
