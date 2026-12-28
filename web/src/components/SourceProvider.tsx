import { useEffect, useState, type ReactNode } from 'react'
import { useLiveSummary } from '../lib/api'
import { SourceContext, type Source } from '../lib/source'

const PATIENCE_MS = 2500

/**
 * The free server sleeps when nobody visits and needs about a minute to start.
 * Until its replay runs, visitors see a snapshot. After that the page stays with live data.
 */
export function SourceProvider({ children }: { children: ReactNode }) {
  const { data, isError } = useLiveSummary()
  const [source, setSource] = useState<Source>('live')
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), PATIENCE_MS)
    return () => clearTimeout(timer)
  }, [])

  let next = source
  if (source === 'live' && !data && (isError || slow)) next = 'snapshot'
  if (source === 'snapshot' && data?.state === 'running') next = 'live'
  if (next !== source) setSource(next)

  return <SourceContext value={next}>{children}</SourceContext>
}
