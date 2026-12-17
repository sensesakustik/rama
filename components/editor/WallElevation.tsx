'use client'

import { SQFT_DIVISOR, type Catalog } from '@/lib/engine/catalog.ts'
import { effectiveMethod, wallPanelLayoutDetails, type PanelLayout } from '@/lib/engine/layout.ts'
import { fixed } from '@/lib/engine/py.ts'
import { EstimateError, type Wall } from '@/lib/engine/types.ts'
import { useCatalog } from './catalog-context'

function wallLayoutOrError(wall: Wall, catalog: Catalog): { method: string; layout: PanelLayout } | { error: string } {
  const method = effectiveMethod(wall, catalog)
  try {
    return { method, layout: wallPanelLayoutDetails(wall, method, catalog) }
  } catch (err) {
    if (err instanceof EstimateError) return { error: err.message }
    throw err
  }
}

/** Elevation of a wall: panel pieces after openings, bay and row lines, openings on top. Same picture as the desktop app. */
export default function WallElevation({ wall, className = '' }: { wall: Wall; className?: string }) {
  const result = wallLayoutOrError(wall, useCatalog())
  if ('error' in result) {
    return (
      <p role="alert" className="bg-danger-bg px-3 py-6 text-center text-sm text-danger">
        Can’t draw this wall: {result.error}
      </p>
    )
  }
  const { method, layout } = result
  const { widths, heights, pieceRects, deductions } = layout
  const W = Math.max(wall.width, 1)
  const H = Math.max(wall.height, 1)
  // Everything is drawn in millimetres; text and margins scale with the wall.
  const unit = Math.max(W, H) / 100
  const font = unit * 2.6
  const padX = unit * 9
  const padTop = unit * 7
  const padBottom = unit * 8
  const y = (bottom: number, height: number) => H - bottom - height

  const gross = (wall.width * wall.height) / SQFT_DIVISOR
  const deducted = deductions.reduce((s, d) => s + d.width * d.height, 0) / SQFT_DIVISOR
  const summary = `${wall.panel_type} | ${method} | ${widths.length} bays × ${heights.length} rows | ${pieceRects.length} pieces | Net ${fixed(gross - deducted, 2)} sq.ft`

  // Running edges of each bay (from the left) and row (from the bottom).
  const bayStarts = widths.map((_, i) => widths.slice(0, i).reduce((s, v) => s + v, 0))
  const rowStarts = heights.map((_, j) => heights.slice(0, j).reduce((s, v) => s + v, 0))
  return (
    <figure className={className}>
      <svg
        viewBox={`${-padX} ${-padTop} ${W + padX * 2} ${H + padTop + padBottom}`}
        className="h-auto max-h-[420px] w-full"
        role="img"
        aria-label={`Elevation of ${wall.reference}, ${wall.width} by ${wall.height} mm. Bays ${widths.join(', ')} mm; rows ${heights.join(', ')} mm from the bottom; ${deductions.length} openings.`}
        fontFamily="inherit"
      >
        {pieceRects.map(([px, py, pw, ph, irregular], i) => (
          <g key={i}>
            <rect
              x={px}
              y={y(py, ph)}
              width={pw}
              height={ph}
              fill="var(--color-plan-panel)"
              stroke="var(--color-plan-reused-line)"
              strokeWidth={1.2}
              vectorEffect="non-scaling-stroke"
            >
              <title>{`Piece ${pw}×${ph} mm${irregular ? ' (L/U shape)' : ''}`}</title>
            </rect>
            {pw > unit * 9 && ph > unit * 4.5 && (
              <text
                x={px + pw / 2}
                y={y(py, ph) + ph / 2}
                fontSize={font * 0.85}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="var(--color-senses-gray-800)"
              >
                {pw}×{ph}
              </text>
            )}
          </g>
        ))}

        {widths.map((bw, i) => {
          const x0 = bayStarts[i]
          const bx = x0 + bw
          return (
            <g key={`b${i}`}>
              <text
                x={x0 + bw / 2}
                y={-unit * 2.5}
                fontSize={font}
                fontWeight={700}
                textAnchor="middle"
                fill="var(--color-senses-black)"
              >
                B{i + 1}: {bw}
              </text>
              {i < widths.length - 1 && (
                <line
                  x1={bx}
                  y1={0}
                  x2={bx}
                  y2={H}
                  stroke="var(--color-plan-reused-line)"
                  strokeDasharray="4 3"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </g>
          )
        })}
        {heights.map((hh, j) => {
          const y0 = rowStarts[j]
          const by = y0 + hh
          return (
            <g key={`h${j}`}>
              <text
                x={-unit * 1.5}
                y={H - y0 - hh / 2}
                fontSize={font}
                textAnchor="end"
                dominantBaseline="middle"
                fill="var(--color-senses-black)"
              >
                {hh}
              </text>
              {j < heights.length - 1 && (
                <line
                  x1={0}
                  y1={H - by}
                  x2={W}
                  y2={H - by}
                  stroke="var(--color-plan-reused-line)"
                  strokeDasharray="4 3"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </g>
          )
        })}

        {deductions.map((d, i) => (
          <g key={`d${i}`}>
            <rect
              x={d.left}
              y={y(d.bottom, d.height)}
              width={d.width}
              height={d.height}
              fill="var(--color-plan-full)"
              fillOpacity={0.9}
              stroke="var(--color-plan-full-line)"
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            >
              <title>{`${d.name}: ${d.width}×${d.height} mm, ${d.left} mm from left, ${d.bottom} mm from bottom`}</title>
            </rect>
            <text
              x={d.left + d.width / 2}
              y={y(d.bottom, d.height) + d.height / 2}
              fontSize={font * 0.9}
              fontWeight={700}
              textAnchor="middle"
              fill="var(--color-plan-full-line)"
            >
              <tspan x={d.left + d.width / 2} dy="-0.2em">
                {d.name}
              </tspan>
              <tspan x={d.left + d.width / 2} dy="1.2em">
                {d.width}×{d.height}
              </tspan>
            </text>
          </g>
        ))}

        <rect
          x={0}
          y={0}
          width={W}
          height={H}
          fill="none"
          stroke="var(--color-senses-black)"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
        <text
          x={W / 2}
          y={H + unit * 5}
          fontSize={font * 1.05}
          fontWeight={700}
          textAnchor="middle"
          fill="var(--color-senses-black)"
        >
          Total width: {wall.width} mm × Height: {wall.height} mm
        </text>
      </svg>
      <figcaption className="mt-2 text-sm text-senses-gray-700">{summary}</figcaption>
    </figure>
  )
}
