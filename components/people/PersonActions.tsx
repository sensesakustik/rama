'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { removeMember, setMemberStatus, updateMember } from '@/app/actions/people'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'
import type { RoleKey, TeamKey } from '@/components/shell/roles'
import PersonFields, { type PersonValues } from './PersonFields'

interface Person {
  id: string
  email: string
  name: string
  role: RoleKey
  team: TeamKey
  status: 'ACTIVE' | 'SUSPENDED'
}

type Mode = 'edit' | 'suspend' | 'remove' | null

export default function PersonActions({
  person,
  isSelf,
  locked,
  canRemove,
}: {
  person: Person
  isSelf: boolean
  locked: boolean
  canRemove: boolean
}) {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>(null)
  const [values, setValues] = useState<PersonValues>({ name: person.name, role: person.role, team: person.team })
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const label = person.name || person.email
  const suspended = person.status === 'SUSPENDED'

  function open(next: Mode) {
    setError(null)
    setValues({ name: person.name, role: person.role, team: person.team })
    setMode(next)
  }

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null)
    startTransition(async () => {
      const result = await action()
      if (!result.ok) return setError(result.error ?? 'That didn’t work.')
      setMode(null)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-wrap justify-end gap-1">
      <Button variant="ghost" size="sm" onClick={() => open('edit')} aria-label={`Edit ${label}`}>
        Edit
      </Button>
      {suspended ? (
        <Button
          variant="ghost"
          size="sm"
          disabled={pending}
          onClick={() => run(() => setMemberStatus({ id: person.id, status: 'ACTIVE' }))}
          aria-label={`Restore access for ${label}`}
        >
          Restore
        </Button>
      ) : (
        !isSelf &&
        !locked && (
          <Button variant="ghost" size="sm" onClick={() => open('suspend')} aria-label={`Suspend ${label}`}>
            Suspend
          </Button>
        )
      )}
      {canRemove && !isSelf && !locked && (
        <Button variant="ghost" size="sm" onClick={() => open('remove')} aria-label={`Remove ${label}`}>
          Remove
        </Button>
      )}
      {error && mode === null && (
        <p role="alert" className="w-full text-right text-xs text-danger">
          {error}
        </p>
      )}

      <Dialog open={mode === 'edit'} onClose={() => setMode(null)} title={`Edit ${label}`} description={person.email}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            run(() => updateMember({ id: person.id, ...values }))
          }}
          className="space-y-4"
        >
          <PersonFields
            values={values}
            onChange={setValues}
            roleLocked={
              locked
                ? 'Set in the server settings (SUPERADMIN_EMAILS).'
                : isSelf
                  ? 'You can’t change your own access.'
                  : undefined
            }
          />
          {values.role !== person.role && (
            <Notice tone="info">
              Changing access signs {label} out. Their new access applies when they sign in again.
            </Notice>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setMode(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={mode === 'suspend'} onClose={() => setMode(null)} title={`Suspend ${label}?`} size="sm">
        <p className="text-sm text-senses-gray-700">
          They’re signed out at once and can’t sign in until you restore them. Their projects stay as they are.
        </p>
        {error && (
          <Notice tone="error" className="mt-4">
            {error}
          </Notice>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setMode(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() => run(() => setMemberStatus({ id: person.id, status: 'SUSPENDED' }))}
          >
            {pending ? 'Suspending…' : 'Suspend access'}
          </Button>
        </div>
      </Dialog>

      <Dialog open={mode === 'remove'} onClose={() => setMode(null)} title={`Remove ${label}?`} size="sm">
        <p className="text-sm text-senses-gray-700">
          They haven’t worked on any project, so their access record is deleted. You can add them again later.
        </p>
        {error && (
          <Notice tone="error" className="mt-4">
            {error}
          </Notice>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setMode(null)}>
            Cancel
          </Button>
          <Button variant="danger" disabled={pending} onClick={() => run(() => removeMember(person.id))}>
            {pending ? 'Removing…' : 'Remove'}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
