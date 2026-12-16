export default function Loading() {
  return (
    <div role="status" aria-busy="true" className="space-y-4 px-4 py-8 sm:px-8">
      <span className="sr-only">Loading…</span>
      <div className="h-9 w-56 animate-pulse bg-senses-gray-50" />
      <div className="h-4 w-80 animate-pulse bg-senses-gray-50" />
      <div className="mt-6 h-64 animate-pulse bg-senses-gray-50" />
    </div>
  )
}
