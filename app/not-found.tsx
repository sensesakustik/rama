import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <p className="mt-2 text-senses-gray-600">This address isn’t part of RAMA.</p>
      <Link
        href="/"
        className="mt-6 bg-senses-black px-4 py-2.5 text-sm font-medium text-white hover:bg-senses-gray-800"
      >
        Go to projects
      </Link>
    </main>
  )
}
