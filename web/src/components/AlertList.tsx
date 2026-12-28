import { Link } from 'react-router'
import type { Alert } from '../lib/api'
import { formatFactoryTime, formatPeriod } from '../lib/format'
import { MoreThanUsual } from './MoreThanUsual'
import { SimulatedLabel } from './SimulatedLabel'
import { StatusBadge } from './StatusBadge'

export function AlertList({ alerts, names }: { alerts: Alert[]; names?: Map<string, string> }) {
  return (
    <ul className="divide-y divide-line">
      {alerts.map((alert) => (
        <li
          key={alert.id}
          className="grid gap-x-6 gap-y-1 py-4 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto]"
        >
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
            <MoreThanUsual alert={alert} />
          </div>
          <p className="text-sm text-ink-soft sm:text-right">
            {alert.closed_at === null
              ? `Since ${formatFactoryTime(alert.opened_at)}`
              : formatPeriod(alert.opened_at, alert.closed_at)}
          </p>
        </li>
      ))}
    </ul>
  )
}
