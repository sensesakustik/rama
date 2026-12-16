'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { createImportedProject, previewImport, type ImportPreview } from '@/app/actions/projects'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, TextInput, inputClass } from '@/components/ui/field'
import { Notice } from '@/components/ui/notice'

const MAX_BYTES = 8 * 1024 * 1024

export default function ImportProjectButton() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function close() {
    setOpen(false)
    setPreview(null)
    setError(null)
  }

  function read(form: FormData) {
    setError(null)
    const file = form.get('file')
    if (file instanceof File && file.size > MAX_BYTES)
      return setError('This file is larger than 8 MB. Import a smaller file.')
    startTransition(async () => {
      const result = await previewImport(form)
      if (!result.ok) return setError(result.error)
      setPreview(result)
      setName(result.name || '')
      setLocation(result.location || '')
    })
  }

  function create() {
    if (!preview) return
    setError(null)
    startTransition(async () => {
      const result = await createImportedProject({ name, location, doc: preview.doc })
      if (!result.ok) return setError(result.error)
      router.push(`/projects/${result.id}`)
    })
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Import
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title="Import a project"
        description="A project file saved by the RAMA desktop app (.json), or the RAMA Excel template (.xlsx)."
      >
        {!preview ? (
          <form action={read} className="space-y-4">
            <div>
              <label
                htmlFor="import-file"
                className="mb-1.5 block text-xs font-bold tracking-widest text-senses-gray-500 uppercase"
              >
                File
              </label>
              <input id="import-file" name="file" type="file" accept=".json,.xlsx" required className={inputClass} />
            </div>
            <p className="text-sm text-senses-gray-600">
              Filling in walls in Excel?{' '}
              <a href="/api/import-template" className="font-medium text-senses-black underline">
                Download the Excel template
              </a>
              . Nothing is saved until you check the walls found and confirm.
            </p>
            {error && <Notice tone="error">{error}</Notice>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? 'Reading file…' : 'Read file'}
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-px border border-senses-gray-100 bg-senses-gray-100 sm:grid-cols-4">
              {[
                ['Floors', preview.preview.floors],
                ['Rooms', preview.preview.rooms],
                ['Walls', preview.preview.walls],
                ['Openings', preview.preview.deductions],
              ].map(([label, value]) => (
                <div key={label} className="bg-white px-3 py-2">
                  <dt className="text-xs text-senses-gray-500">{label}</dt>
                  <dd className="tabular text-xl font-bold">{value}</dd>
                </div>
              ))}
            </dl>
            {preview.doc.colorline_mappings.some((m) => m.drawing_code.startsWith('IMP-')) && (
              <Notice tone="warning">
                Colours from the spreadsheet were added to the Colorline Master as IMP codes at 9 mm. Check their
                thickness and Senses colour under Colours &amp; fabrics before you rely on the estimate.
              </Notice>
            )}
            <Field label="Project name">
              {(id) => (
                <TextInput id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} required />
              )}
            </Field>
            <Field label="Location">
              {(id) => (
                <TextInput id={id} value={location} onChange={(e) => setLocation(e.target.value)} maxLength={200} />
              )}
            </Field>
            {error && <Notice tone="error">{error}</Notice>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPreview(null)}>
                Choose another file
              </Button>
              <Button onClick={create} disabled={pending || !name.trim()}>
                {pending ? 'Creating…' : 'Create project'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  )
}
