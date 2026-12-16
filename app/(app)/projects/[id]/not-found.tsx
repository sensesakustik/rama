import { ButtonLink } from '@/components/ui/button'

export default function ProjectNotFound() {
  return (
    <div className="px-4 py-16 text-center sm:px-8">
      <h1 className="text-2xl font-bold">Project not found</h1>
      <p className="mt-2 text-senses-gray-600">It may have been deleted, or the link is wrong.</p>
      <ButtonLink href="/" className="mt-6">
        Back to projects
      </ButtonLink>
    </div>
  )
}
