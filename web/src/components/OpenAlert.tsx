import { Link } from 'react-router'
import { useAlerts } from '../lib/api'
import { SimulatedLabel } from './SimulatedLabel'
import { StatusBadge } from './StatusBadge'

/** Says what is wrong right now, before any numbers. */
export function OpenAlert({ names }: { names: Map<string, string> }) {
  const alerts = useAlerts({}, 5)
  const alert = alerts.data?.pages[0]?.items.find((a) => a.closed_at === null)
  if (!alert) return null
  return (
    <Link
      to={alert.machine ? `/machines/${alert.machine}` : '/alerts'}
      className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-panel px-5 py-3.5 hover:bg-raised sm:px-8"
    >
      <StatusBadge status={alert.kind} />
      <span className="font-semibold">
        {alert.machine ? (names.get(alert.machine) ?? alert.machine) : 'All sensors'}
      </span>
      <span>{alert.reason}</span>
      {alert.scenario && <SimulatedLabel />}
    </Link>
  )
}
