import type { Alert } from '../lib/api'
import { formatKw } from '../lib/format'

/** The usual power in grey and what came on top of it in red, on the same scale. */
export function MoreThanUsual({ alert }: { alert: Alert }) {
  const { kind, kw, usual_kw: usual } = alert
  if (kind !== 'high_usage' || kw === null || usual === null || kw <= usual) return null
  return (
    <div className="mt-3 max-w-md text-sm">
      <div className="flex h-2 gap-0.5" aria-hidden="true">
        <span className="bg-line-dark" style={{ width: `${(usual / kw) * 100}%` }} />
        <span className="flex-1 bg-alert" />
      </div>
      <div className="mt-1 flex justify-between gap-4">
        <span className="text-ink-soft">{`${formatKw(usual)} usual`}</span>
        <span className="font-medium text-alert">{`${formatKw(kw - usual)} more`}</span>
      </div>
    </div>
  )
}
