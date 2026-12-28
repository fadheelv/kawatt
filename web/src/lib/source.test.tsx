import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { alert, forecasts, series } from '../test/data'
import { open, serve, summary } from '../test/server'

const STARTING = /The live demo is starting/
const SNAPSHOT = {
  '/snapshot/summary.json': summary({ today: { kwh: 1111, completeness: 1, scenario: false } }),
  '/snapshot/forecasts.json': forecasts,
  '/snapshot/alerts.json': {
    items: [
      alert({ id: 3, reason: 'Saved fan alert.', machine: 'exhaust-fan-1', kind: 'off_hours' }),
      alert({ id: 2, reason: 'Saved pelletizer alert.' }),
      alert({ id: 1, reason: 'Saved gap.', machine: null, kind: 'offline' }),
    ],
    next_cursor: null,
  },
  '/snapshot/series-pelletizer-1-48h.json': series(),
}
const down = () => {
  throw new TypeError('Failed to fetch')
}

afterEach(() => void vi.useRealTimers())

test('an unreachable server shows the snapshot and says so', async () => {
  serve({ ...SNAPSHOT, '/summary': down })
  open('/')
  expect(await screen.findByText('1,111 kWh')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent(STARTING)
  expect(screen.getByRole('status')).toHaveTextContent('Wed 28 Mar, 14:15 factory time')
  expect(screen.queryByText(/Can't reach/)).not.toBeInTheDocument()
})

test('a server that does not answer shows the snapshot within seconds', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  serve({ ...SNAPSHOT, '/summary': () => new Promise<Response>(() => {}) })
  open('/')
  expect(screen.queryByText('1,111 kWh')).not.toBeInTheDocument()
  await act(() => vi.advanceTimersByTimeAsync(3000))
  expect(await screen.findByText('1,111 kWh')).toBeInTheDocument()
})

test('live data replaces the snapshot only when the replay runs', async () => {
  let answer: () => Response = down
  serve({ ...SNAPSHOT, '/summary': () => answer() })
  const { client } = open('/')
  await screen.findByText('1,111 kWh')
  for (const state of ['waiting', 'stopped'] as const) {
    answer = () => Response.json(summary({ state }))
    await act(() => client.refetchQueries())
    expect(screen.getByText('1,111 kWh')).toBeInTheDocument()
  }
  answer = () => Response.json(summary())
  await act(() => client.refetchQueries())
  expect(await screen.findByText('4,210 kWh')).toBeInTheDocument()
  expect(screen.queryByText(STARTING)).not.toBeInTheDocument()
})

test('a server that answers first never shows the snapshot', async () => {
  const urls = serve({ ...SNAPSHOT, '/summary': summary() })
  open('/')
  await screen.findByText('4,210 kWh')
  expect(urls.filter((u) => u.pathname.startsWith('/snapshot'))).toEqual([])
})

test('after a few minutes it stops promising a quick start', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  serve({ ...SNAPSHOT, '/summary': down })
  open('/')
  await screen.findByText(STARTING)
  await act(() => vi.advanceTimersByTimeAsync(4 * 60_000))
  expect(await screen.findByText(/The live demo isn't available right now/)).toBeInTheDocument()
})

test('alert filters work on the snapshot', async () => {
  serve({ ...SNAPSHOT, '/summary': down })
  open('/alerts')
  expect(await screen.findByText('Saved fan alert.')).toBeInTheDocument()
  await userEvent.selectOptions(await screen.findByLabelText('Machine'), 'Pelletizer 1')
  await waitFor(() => expect(screen.queryByText('Saved fan alert.')).not.toBeInTheDocument())
  expect(screen.getByText('Saved pelletizer alert.')).toBeInTheDocument()
  expect(screen.getByText('Saved gap.')).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText('Type'), 'No sensor data')
  await waitFor(() => expect(screen.queryByText('Saved pelletizer alert.')).not.toBeInTheDocument())
})

test('the machine page works on the snapshot', async () => {
  serve({ ...SNAPSHOT, '/summary': down })
  open('/machines/pelletizer-1')
  expect(await screen.findByText('4,100 kWh')).toBeInTheDocument()
  expect(screen.getByText('4,321 kWh')).toBeInTheDocument()
})
