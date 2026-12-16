import { fixed } from '@/lib/engine/py.ts'
import type { EstimateView } from '@/lib/estimate-service'

const SQFT_TO_SQM = 0.09290304

function Kpi({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="bg-white px-4 py-3">
      <dt className="text-xs font-bold tracking-widest text-senses-gray-500 uppercase">{label}</dt>
      <dd className="tabular mt-1 text-2xl font-bold">{value}</dd>
      {detail && <dd className="tabular text-sm text-senses-gray-600">{detail}</dd>}
    </div>
  )
}

/** The estimate in the same words as the desktop app’s summary, laid out for reading. */
export default function EstimateSummary({
  view,
  projectName,
  location,
}: {
  view: EstimateView
  projectName: string
  location: string
}) {
  const k = view.kpis
  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-px border border-senses-gray-100 bg-senses-gray-100 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Raw sheets" value={`${k.sheets}`} detail="sheets to cut" />
        <Kpi
          label="Laid area"
          value={`${fixed(k.laidSqft, 2)} sq.ft`}
          detail={`${fixed(k.laidSqft * SQFT_TO_SQM, 2)} m²`}
        />
        <Kpi
          label="Raw material"
          value={`${fixed(k.rawSqft, 2)} sq.ft`}
          detail={`${fixed(k.rawSqft * SQFT_TO_SQM, 2)} m²`}
        />
        <Kpi label="Wastage" value={`${fixed(k.wastagePct, 1)}%`} detail="raw vs laid" />
        <Kpi
          label="Offcut reuse"
          value={`${k.reusedPieces} pcs`}
          detail={k.reusedPieces ? `~${k.savedSheets} sheets saved` : 'none reused'}
        />
        <Kpi
          label="Fabric"
          value={k.fabricMeters === null ? 'None' : `${fixed(k.fabricMeters, 2)} m`}
          detail={k.fabricMeters === null ? undefined : 'running metres'}
        />
      </dl>

      <section aria-labelledby="by-size" className="border border-senses-gray-100 bg-white p-5">
        <h2 id="by-size" className="text-lg font-bold">
          Raw material by size
        </h2>
        <p className="mt-0.5 text-sm text-senses-gray-600">
          {projectName} | {location || 'Location not specified'}
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="tabular w-full text-sm">
            <thead className="border-b border-senses-gray-100 text-left text-xs font-bold tracking-wider text-senses-gray-500 uppercase">
              <tr>
                <th scope="col" className="py-2 pr-4">
                  Sheet size (mm)
                </th>
                <th scope="col" className="py-2 pr-4 text-right">
                  Sheets
                </th>
                <th scope="col" className="py-2 pr-4 text-right">
                  Raw area (sq.ft)
                </th>
                <th scope="col" className="py-2 text-right">
                  Laid area (sq.ft)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-senses-gray-100">
              {view.bySize.map((s) => (
                <tr key={s.size.join('x')}>
                  <td className="py-2 pr-4">
                    {s.size[0]} × {s.size[1]}
                  </td>
                  <td className="py-2 pr-4 text-right">{s.sheets}</td>
                  <td className="py-2 pr-4 text-right">{fixed(s.raw_area, 2)}</td>
                  <td className="py-2 text-right">{fixed(s.laid_area, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="per-wall">
        <h2 id="per-wall" className="mb-3 text-lg font-bold">
          Wall by wall
        </h2>
        <ul className="grid gap-3 lg:grid-cols-2">
          {view.walls.map((r) => {
            const w = r.wall
            return (
              <li key={r.identity} className="border border-senses-gray-100 bg-white p-4 text-sm">
                <p className="font-bold">{r.identity}</p>
                <p className="text-senses-gray-700">
                  {w.width} × {w.height} mm | {w.panel_type} | {w.project_color || w.color}
                </p>
                <dl className="tabular mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                  <dt className="text-senses-gray-500">Method</dt>
                  <dd>
                    {r.method} | Raw {w.sheet_width} × {w.sheet_height} mm | Offcut reuse{' '}
                    {r.reuse_enabled ? 'Yes' : 'No'}
                  </dd>
                  <dt className="text-senses-gray-500">Bays ({r.widths.length})</dt>
                  <dd>{r.widths.join(' + ')} mm</dd>
                  <dt className="text-senses-gray-500">Rows, bottom up</dt>
                  <dd>{r.heights.join(' + ')} mm</dd>
                  <dt className="text-senses-gray-500">Pieces</dt>
                  <dd>
                    {r.panel_count} pieces | {r.wall_sheet_count} original sheets | {r.reuse_count} reused | Net laid{' '}
                    {fixed(r.laid_area, 2)} sq.ft
                  </dd>
                  <dt className="text-senses-gray-500">Openings ({r.deductions.length})</dt>
                  <dd>
                    {r.deductions.length
                      ? r.deductions
                          .map((d) => `${d.name} ${d.width}x${d.height} mm at (${d.left}, ${d.bottom})`)
                          .join('; ')
                      : 'None'}
                  </dd>
                </dl>
              </li>
            )
          })}
        </ul>
      </section>

      {view.fabric.length > 0 && (
        <section aria-labelledby="fabric-qty" className="border border-senses-gray-100 bg-white p-5">
          <h2 id="fabric-qty" className="text-lg font-bold">
            Fabric quantity (running metres)
          </h2>
          <ul className="tabular mt-3 space-y-1 text-sm">
            {view.fabric.map(({ summary: f }) => (
              <li key={`${f.fabric_name}|${f.color}|${f.roll_width}`}>
                {f.color} | {f.fabric_name} | Roll {f.roll_width} mm: <strong>{fixed(f.length_m, 3)} m</strong> (
                {f.piece_count} pcs, {fixed(f.efficiency_pct, 1)}% roll efficiency)
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-senses-gray-600">
            Fabric cut allowance: Arcstick A 30 mm per side; all other fabric panels 60 mm per side. Fixed orientation.
          </p>
        </section>
      )}

      <div className="space-y-1 text-xs text-senses-gray-600">
        <p>Offcut allocation events: {view.reuseLog.length}.</p>
        <p>Reuse is pooled only for matching panel type, colour, thickness and exact raw material dimensions.</p>
        <p>
          Packing uses multi-strategy 2D guillotine optimisation (fixed orientation; no rotation, kerf, edge trim or
          damage allowance).
        </p>
      </div>
    </div>
  )
}
