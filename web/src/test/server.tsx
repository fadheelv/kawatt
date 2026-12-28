import { QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import { App } from '../App'
import { createQueryClient, type Summary } from '../lib/api'

type Answer = unknown | (() => Response | Promise<Response>)

/** Answers GET requests by path. Unknown paths fail the way an unknown page would. */
export function serve(routes: Record<string, Answer>) {
  const urls: URL[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    urls.push(url)
    const answer = routes[url.pathname]
    if (typeof answer === 'function') return (answer as () => Response)()
    if (answer === undefined) return Response.json({ detail: 'Not found' }, { status: 404 })
    return Response.json(answer)
  })
  return urls
}

export function open(path: string) {
  const client = createQueryClient()
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { client, ...view }
}

const names = {
  'pelletizer-1': 'Pelletizer 1',
  'pelletizer-2': 'Pelletizer 2',
  'exhaust-fan-1': 'Exhaust Fan 1',
}

export function summary(changes: Partial<Summary> = {}): Summary {
  return {
    state: 'running',
    factory_time: '2018-03-28T14:15:00-03:00',
    last_ingest_at: '2026-12-28T08:15:19Z',
    today: { kwh: 4210.4, completeness: 0.98, scenario: false },
    tomorrow: { kwh: 8122.1, low: 4363.2, high: 11033.9 },
    tariff_idr_per_kwh: null,
    open_alerts: 0,
    machines: Object.entries(names).map(([slug, name]) => ({
      slug,
      name,
      status: 'normal',
      kw: 60,
      usual_kw: 58,
      scenario: false,
    })),
    ...changes,
  }
}
