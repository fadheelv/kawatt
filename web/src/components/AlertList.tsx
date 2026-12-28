import { Link } from 'react-router'
import type { Alert } from '../lib/api'
import { formatFactoryTime } from '../lib/format'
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
            </div>
            <p className="text-sm text-ink-soft sm:text-right">
              {alert.closed_at === null
                ? `Since ${formatFactoryTime(alert.opened_at)}`
                : `${formatFactoryTime(alert.opened_at)} to ${formatFactoryTime(alert.closed_at)}`}
            </p>
          </li>
        ))}
      </ul>
    </>
  )
}
