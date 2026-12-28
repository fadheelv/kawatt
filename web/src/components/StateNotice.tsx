import type { Summary } from '../lib/api'
import { formatFactoryTime } from '../lib/format'

export function StateNotice({ summary, failed }: { summary?: Summary; failed: boolean }) {
  let text: string | null = null
  if (failed) text = "Can't reach the server. Retrying…"
  else if (summary?.state === 'stopped' && summary.factory_time)
    text = `Demo paused. Last data: ${formatFactoryTime(summary.factory_time)} factory time`
  return (
    <div role="status">
      {text && (
        <p className="mb-6 rounded border-2 border-ink bg-panel px-4 py-3 font-semibold">{text}</p>
      )}
    </div>
  )
}
