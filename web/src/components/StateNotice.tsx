import { useEffect, useState } from 'react'
import type { Summary } from '../lib/api'
import { formatFactoryTime } from '../lib/format'
import { useSource } from '../lib/source'

const USUAL_START_MS = 3 * 60_000

export function StateNotice({ summary, failed }: { summary?: Summary; failed: boolean }) {
  const saved = useSource() === 'snapshot'
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => setLate(true), USUAL_START_MS)
    return () => clearTimeout(timer)
  }, [saved])

  const time = summary?.factory_time && `${formatFactoryTime(summary.factory_time)} factory time`
  let text: string | null = null
  if (failed) text = "Can't reach the server. Retrying…"
  else if (saved && time)
    text = late
      ? `The live demo isn't available right now. This is a snapshot from ${time}.`
      : `The live demo is starting, which takes about a minute. This is a snapshot from ${time}.`
  else if (summary?.state === 'stopped' && time) text = `Demo paused. Last data: ${time}`
  return (
    <div role="status">
      {text && (
        <p className="mb-4 rounded-lg border-2 border-ink bg-panel px-5 py-3 font-semibold sm:px-8">
          {text}
        </p>
      )}
    </div>
  )
}
