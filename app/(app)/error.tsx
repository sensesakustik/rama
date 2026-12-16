'use client'

import { Button } from '@/components/ui/button'

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="px-4 py-16 text-center sm:px-8">
      <h1 className="text-2xl font-bold">This page didn’t load</h1>
      <p className="mt-2 text-senses-gray-600">
        Something went wrong on the server. Try again, and tell your RAMA Super Admin if it keeps happening.
      </p>
      <Button onClick={reset} className="mt-6">
        Try again
      </Button>
    </div>
  )
}
