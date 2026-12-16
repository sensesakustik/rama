import { fixed } from '@/lib/engine/py.ts'
import type { EstimateView } from '@/lib/estimate-service'

/** Sales quantities and the purchase forecast, with the desktop app’s columns. */
export default function SalesPurchase({ view }: { view: EstimateView }) {
  return (
    <div className="grid gap-6 2xl:grid-cols-2">
      <section aria-labelledby="sales-h" className="min-w-0 border border-senses-gray-100 bg-white p-5">
        <h2 id="sales-h" className="text-lg font-bold">
          Sales quantities
        </h2>
        <p className="mt-0.5 text-sm text-senses-gray-600">
          Laid and material area by product, drawing code, raw size and thickness.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="tabular w-full min-w-[620px] text-sm">
            <thead className="border-b border-senses-gray-100 text-left text-xs font-bold tracking-wider text-senses-gray-500 uppercase">
              <tr>
                <th scope="col" className="py-2 pr-3">
                  #
                </th>
                <th scope="col" className="py-2 pr-3">
                  Product
                </th>
                <th scope="col" className="py-2 pr-3">
                  Code
                </th>
                <th scope="col" className="py-2 pr-3">
                  Raw size
                </th>
                <th scope="col" className="py-2 pr-3">
                  Thick
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Laid (m²)
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Material (m²)
                </th>
                <th scope="col" className="py-2 text-right">
                  Wastage
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-senses-gray-100">
              {view.sales.map((r) => (
                <tr key={r[0]}>
                  <td className="py-2 pr-3">{r[0]}</td>
                  <td className="py-2 pr-3">{r[1]}</td>
                  <td className="py-2 pr-3">{r[2]}</td>
                  <td className="py-2 pr-3">{r[3]}</td>
                  <td className="py-2 pr-3">{r[4]}</td>
                  <td className="py-2 pr-3 text-right">{r[5]}</td>
                  <td className="py-2 pr-3 text-right">{r[6]}</td>
                  <td className="py-2 text-right">{fixed(r[7] * 100, 1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="purchase-h" className="min-w-0 border border-senses-gray-100 bg-white p-5">
        <h2 id="purchase-h" className="text-lg font-bold">
          Purchase forecast
        </h2>
        <p className="mt-0.5 text-sm text-senses-gray-600">What to order, with a 5% ordering cushion.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="tabular w-full min-w-[680px] text-sm">
            <thead className="border-b border-senses-gray-100 text-left text-xs font-bold tracking-wider text-senses-gray-500 uppercase">
              <tr>
                <th scope="col" className="py-2 pr-3">
                  #
                </th>
                <th scope="col" className="py-2 pr-3">
                  Material
                </th>
                <th scope="col" className="py-2 pr-3">
                  Project colour
                </th>
                <th scope="col" className="py-2 pr-3">
                  Senses colour
                </th>
                <th scope="col" className="py-2 pr-3">
                  Raw size
                </th>
                <th scope="col" className="py-2 pr-3">
                  Thick
                </th>
                <th scope="col" className="py-2 pr-3">
                  Unit
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Required
                </th>
                <th scope="col" className="py-2 text-right">
                  Order +5%
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-senses-gray-100">
              {view.purchase.map((r) => (
                <tr key={r[0]}>
                  <td className="py-2 pr-3">{r[0]}</td>
                  <td className="py-2 pr-3">{r[1]}</td>
                  <td className="py-2 pr-3">{r[2]}</td>
                  <td className="py-2 pr-3">{r[3]}</td>
                  <td className="py-2 pr-3">{r[4]}</td>
                  <td className="py-2 pr-3">{r[5]}</td>
                  <td className="py-2 pr-3">{r[6]}</td>
                  <td className="py-2 pr-3 text-right">{r[7]}</td>
                  <td className="py-2 text-right font-semibold">{r[8]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
