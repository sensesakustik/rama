'use client'

import { createContext, use, useMemo, type ReactNode } from 'react'
import { makeCatalog, type Catalog, type CatalogData } from '@/lib/engine/catalog.ts'

// The product and finish catalogue for the editor's forms, loaded from the database by the page.

const CatalogContext = createContext<Catalog | null>(null)

export function CatalogProvider({ data, children }: { data: CatalogData; children: ReactNode }) {
  const catalog = useMemo(() => makeCatalog(data), [data])
  return <CatalogContext value={catalog}>{children}</CatalogContext>
}

export function useCatalog(): Catalog {
  const catalog = use(CatalogContext)
  if (!catalog) throw new Error('useCatalog must be used inside CatalogProvider')
  return catalog
}
