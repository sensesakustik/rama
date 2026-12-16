'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { createProject } from '@/app/actions/projects'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, TextInput } from '@/components/ui/field'
import { Notice } from '@/components/ui/notice'

export default function NewProjectButton() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(form: FormData) {
    setError(null)
    startTransition(async () => {
      const result = await createProject({
        name: String(form.get('name') ?? ''),
        location: String(form.get('location') ?? ''),
      })
      if (!result.ok) return setError(result.error)
      router.push(`/projects/${result.id}`)
    })
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>New project</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New project" size="sm">
        <form action={submit} className="space-y-4">
          <Field label="Project name">
            {(id) => (
              <TextInput id={id} name="name" required maxLength={200} autoFocus placeholder="e.g. Orion Auditorium" />
            )}
          </Field>
          <Field label="Location" hint="Optional. City or site address.">
            {(id, hint) => (
              <TextInput id={id} name="location" maxLength={200} aria-describedby={hint} placeholder="e.g. Pune" />
            )}
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Creating…' : 'Create project'}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  )
}
