'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { deleteProject, duplicateProject } from '@/app/actions/projects'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'

export default function ProjectRowActions({
  id,
  name,
  canDuplicate,
  canDelete,
}: {
  id: string
  name: string
  canDuplicate: boolean
  canDelete: boolean
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (!canDuplicate && !canDelete) return null

  function duplicate() {
    setError(null)
    startTransition(async () => {
      const result = await duplicateProject(id)
      if (!result.ok) return setError(result.error)
      router.push(`/projects/${result.id}`)
    })
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteProject(id)
      if (!result.ok) return setError(result.error)
      setConfirming(false)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-wrap justify-end gap-1">
      {canDuplicate && (
        <Button variant="ghost" size="sm" onClick={duplicate} disabled={pending} aria-label={`Duplicate ${name}`}>
          Duplicate
        </Button>
      )}
      {canDelete && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setConfirming(true)}
          disabled={pending}
          aria-label={`Delete ${name}`}
        >
          Delete
        </Button>
      )}
      {error && !confirming && (
        <p role="alert" className="w-full text-right text-xs text-danger">
          {error}
        </p>
      )}
      <Dialog open={confirming} onClose={() => setConfirming(false)} title="Delete this project?" size="sm">
        <p className="text-sm text-senses-gray-700">
          <strong>{name}</strong> will be removed from RAMA for everyone. Download its project file first if you might
          need it again.
        </p>
        {error && (
          <Notice tone="error" className="mt-4">
            {error}
          </Notice>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            Keep project
          </Button>
          <Button variant="danger" onClick={remove} disabled={pending}>
            {pending ? 'Deleting…' : 'Delete project'}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
