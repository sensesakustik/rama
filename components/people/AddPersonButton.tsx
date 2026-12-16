'use client'

import { useState, useTransition } from 'react'
import { addMember } from '@/app/actions/people'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, TextInput } from '@/components/ui/field'
import { Notice } from '@/components/ui/notice'
import PersonFields, { type PersonValues } from './PersonFields'

const START: PersonValues = { name: '', role: 'ESTIMATOR', team: 'DESIGN' }

export default function AddPersonButton({ domain }: { domain: string }) {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [values, setValues] = useState<PersonValues>(START)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const result = await addMember({ email, ...values })
      if (!result.ok) return setError(result.error)
      setDone(`${email.trim().toLowerCase()} can now sign in.`)
      setEmail('')
      setValues({ ...START, role: values.role, team: values.team })
    })
  }

  function close() {
    setOpen(false)
    setError(null)
    setDone(null)
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>Add person</Button>
      <Dialog
        open={open}
        onClose={close}
        title="Add a person"
        description={`They sign in with their @${domain} Google account. No password or invite email needed.`}
      >
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Work email">
            {(id) => (
              <TextInput
                id={id}
                type="email"
                autoComplete="off"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setDone(null)
                }}
                placeholder={`name@${domain}`}
                required
                autoFocus
              />
            )}
          </Field>
          <PersonFields values={values} onChange={setValues} />
          {error && <Notice tone="error">{error}</Notice>}
          {done && <Notice tone="success">{done} Add another, or close.</Notice>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={close}>
              Close
            </Button>
            <Button type="submit" disabled={pending || !email.trim()}>
              {pending ? 'Adding…' : 'Add person'}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  )
}
