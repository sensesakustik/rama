import 'server-only'

import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/app/generated/prisma/client'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

// TLS for remote databases (RDS), off for a local Postgres. A ?sslmode= in DATABASE_URL always wins.
function shouldUseSsl(connectionString: string): boolean {
  try {
    const url = new URL(connectionString)
    const sslmode = url.searchParams.get('sslmode')
    if (sslmode) return sslmode !== 'disable'
    return !LOCAL_HOSTS.has(url.hostname)
  } catch {
    return false
  }
}

function createPrismaClient() {
  // `next build` loads server code without querying; it needs no real database address.
  const building = process.env.NEXT_PHASE === 'phase-production-build'
  const connectionString = process.env.DATABASE_URL || (building ? 'postgresql://build@localhost:5432/build' : '')
  if (!connectionString) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.')
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      // RDS certificates are signed by the Amazon root CA, which Node doesn't trust by default.
      ...(shouldUseSsl(connectionString) && { ssl: { rejectUnauthorized: false } }),
    }),
  })
}

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createPrismaClient> }

export const prisma = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
