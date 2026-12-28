import { createContext, useContext } from 'react'

/** Where every page gets its data. All queries switch together, so the two never mix. */
export type Source = 'live' | 'snapshot'

export const SourceContext = createContext<Source>('live')

export function useSource(): Source {
  return useContext(SourceContext)
}
