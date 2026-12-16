import 'server-only'

import { PrismaPg } from '@prisma/adapter-pg'
import { attachDatabasePool } from '@vercel/functions'
import { Pool, type PoolConfig } from 'pg'
import { PrismaClient } from '@/app/generated/prisma/client'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

/**
 * Connection settings for an address. RAMA decides the TLS mode here instead of the address's
 * ?sslmode=, which `pg` would otherwise read as full certificate checking for every host:
 * - local Postgres, or sslmode=disable: no TLS;
 * - Amazon RDS (live): TLS without checking the certificate, because Node doesn't trust the Amazon
 *   root CA by default (add the RDS CA bundle here to check it too);
 * - anything else, such as Neon (staging): TLS with full certificate checking.
 */
function poolConfig(address: string): PoolConfig {
  let url: URL
  try {
    url = new URL(address)
  } catch {
    return { connectionString: address }
  }
  const sslmode = url.searchParams.get('sslmode')
  url.searchParams.delete('sslmode')
  const connectionString = url.toString()
  if (sslmode === 'disable' || (!sslmode && LOCAL_HOSTS.has(url.hostname))) return { connectionString, ssl: false }
  if (url.hostname.endsWith('.rds.amazonaws.com')) return { connectionString, ssl: { rejectUnauthorized: false } }
  return { connectionString, ssl: true }
}

// App traffic uses DATABASE_URL: Neon's pooled address on staging, RDS on live. Migrations use the
// direct address instead (DATABASE_URL_UNPOOLED, see prisma.config.ts).
function createPrismaClient() {
  // `next build` loads server code without querying; it needs no real database address.
  const building = process.env.NEXT_PHASE === 'phase-production-build'
  const connectionString = process.env.DATABASE_URL || (building ? 'postgresql://build@localhost:5432/build' : '')
  if (!connectionString) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.')
  const pool = new Pool(poolConfig(connectionString))
  // On Vercel, closes idle connections before a function is paused, so they don't pile up on Neon.
  // Does nothing anywhere else (the EC2 server, local development).
  attachDatabasePool(pool)
  return new PrismaClient({ adapter: new PrismaPg(pool) })
}

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createPrismaClient> }

export const prisma = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
