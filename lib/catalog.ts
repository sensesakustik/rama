import 'server-only'
import { cache } from 'react'
import { prisma } from '@/lib/db'
import { makeCatalog, type Catalog, type CatalogData, type ProductKind } from '@/lib/engine/catalog.ts'

const KIND: Record<string, ProductKind> = { SHEET: 'sheet', CARA: 'cara', CUSTOM: 'custom', PIECE: 'piece' }

/** The active catalogue from the database, as plain data. Read once per request. */
export const getCatalogData = cache(async (): Promise<CatalogData> => {
  const [products, finishes] = await Promise.all([
    prisma.catalogProduct.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { sizes: { orderBy: { sortOrder: 'asc' } } },
    }),
    prisma.catalogFinish.findMany({
      where: { active: true },
      orderBy: [{ group: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
      include: { group: { select: { name: true, forColour: true, forFabric: true } } },
    }),
  ])
  return {
    products: products.map((p) => ({
      name: p.name,
      category: p.category,
      kind: KIND[p.kind],
      thicknesses: p.thicknessesMm,
      material: p.material,
      fabricRequired: p.fabricRequired,
      fabricWrap: p.fabricWrapMm,
      sizes: p.sizes.map((s) => ({
        width: s.widthMm,
        height: s.heightMm,
        usableWidth: s.usableWidthMm,
        usableHeight: s.usableHeightMm,
        label: s.label,
      })),
      allowCustomSize: p.allowCustomSize,
      limits:
        p.kind === 'CUSTOM' && p.minWidthMm && p.maxWidthMm && p.maxHeightMm
          ? { minWidth: p.minWidthMm, maxWidth: p.maxWidthMm, minHeight: p.minHeightMm, maxHeight: p.maxHeightMm }
          : null,
      aliases: p.aliases,
      assumptions: p.assumptions,
    })),
    finishes: finishes.map((f) => ({
      group: f.group.name,
      series: f.series,
      heading: f.heading,
      code: f.code,
      forColour: f.group.forColour,
      forFabric: f.group.forFabric,
    })),
  }
})

/** The catalogue with its lookups, for the server. */
export const getCatalog = cache(async (): Promise<Catalog> => makeCatalog(await getCatalogData()))
