import { Link } from 'react-router'
import type { Alert } from '../lib/api'
import { formatFactoryTime, formatPeriod } from '../lib/format'
import { SimulatedLabel } from './SimulatedLabel'
import { StatusBadge } from './StatusBadge'

export function AlertList({ alerts, names }: { alerts: Alert[]; names?: Map<string, string> }) {
  return (
    <>
      <p className="mt-3 text-sm text-ink-soft">Times are factory time (Brazil).</p>
      <ul className="divide-y divide-cabinet">
        {alerts.map((alert) => (
          <li key={alert.id} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[1fr_auto]">
            <div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <StatusBadge status={alert.kind} />
                {names &&
                  (alert.machine === null ? (
                    <span className="font-semibold">All sensors</span>
                  ) : (
                    <Link
                      to={`/machines/${alert.machine}`}
                      className="font-semibold underline underline-offset-4"
                    >
                      {names.get(alert.machine) ?? alert.machine}
                    </Link>
                  ))}
                {alert.scenario && <SimulatedLabel />}
              </div>
              <p className="mt-1">{alert.reason}</p>
              {alert.kind === 'high_usage' && alert.kw !== null && alert.usual_kw !== null && (
                <Comparison kw={alert.kw} usual={alert.usual_kw} />
              )}
            </div>
            <p className="text-sm text-ink-soft sm:text-right">
              {alert.closed_at === null
                ? `Since ${formatFactoryTime(alert.opened_at)}`
                : formatPeriod(alert.opened_at, alert.closed_at)}
            </p>
          </li>
        ))}
      </ul>
    </>
  )
}

/** The reason in the text above, as a picture. */
function Comparison({ kw, usual }: { kw: number; usual: number }) {
  return (
    <div className="mt-2 h-2.5 w-full max-w-72 bg-high" aria-hidden="true">
      <div
        className="h-full border-r-2 border-panel bg-cabinet-dark"
        style={{ width: `${Math.min(100, (usual / kw) * 100)}%` }}
      />
    </div>
  )
}
