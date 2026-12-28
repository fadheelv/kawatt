import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { alert } from '../test/data'
import { open, serve, summary } from '../test/server'

function page(items: unknown[], next_cursor: string | null = null) {
  return { '/summary': summary(), '/alerts': { items, next_cursor } }
}

test('shows when, where and why', async () => {
  serve(page([alert({ closed_at: '2018-03-28T18:45:00Z' })]))
  open('/alerts')
  const row = (await screen.findByText(/30% above the usual/)).closest('li')!
  expect(row).toHaveTextContent('High usage')
  expect(row).toHaveTextContent('Pelletizer 1')
  expect(row).toHaveTextContent('Wed 28 Mar, 14:15 to 15:45')
  expect(row).not.toHaveTextContent('Simulated scenario')
  expect(screen.getByText('Times are factory time (Brazil).')).toBeInTheDocument()
})

test('open alert says it is still open', async () => {
  serve(page([alert()]))
  open('/alerts')
  expect(await screen.findByText('Since Wed 28 Mar, 14:15')).toBeInTheDocument()
})

test('simulated alert shows its label', async () => {
  serve(page([alert({ scenario: true })]))
  open('/alerts')
  expect(await screen.findByText('Simulated scenario')).toBeInTheDocument()
})

test('all-sensors alert says All sensors', async () => {
  serve(page([alert({ kind: 'offline', machine: null, reason: 'No readings.' })]))
  open('/alerts')
  expect(await screen.findByText('All sensors')).toBeInTheDocument()
})

test('filters survive reload', async () => {
  const urls = serve(page([]))
  const { unmount } = open('/alerts?machine=pelletizer-2&kind=offline')
  expect(await screen.findByLabelText('Machine')).toHaveValue('pelletizer-2')
  expect(screen.getByLabelText('Type')).toHaveValue('offline')
  const asked = urls.find((u) => u.pathname === '/alerts')!
  expect(asked.search).toContain('machine=pelletizer-2')
  expect(asked.search).toContain('kind=offline')
  unmount()
})

test('choosing a filter asks for matching alerts and can be cleared', async () => {
  const urls = serve(page([]))
  open('/alerts')
  await userEvent.selectOptions(await screen.findByLabelText('Type'), 'High usage')
  await waitFor(() =>
    expect(urls.some((u) => u.searchParams.get('kind') === 'high_usage')).toBe(true),
  )
  await userEvent.click(await screen.findByRole('button', { name: 'Clear filters' }))
  expect(screen.getByLabelText('Type')).toHaveValue('')
})

test('unknown filter values in the address are ignored', async () => {
  const urls = serve(page([alert()]))
  open('/alerts?kind=nonsense&machine=nope')
  expect(await screen.findByText(/30% above the usual/)).toBeInTheDocument()
  expect(urls.filter((u) => u.pathname === '/alerts').at(-1)!.search).not.toMatch(/nonsense|nope/)
})

test('older alerts load on request', async () => {
  let asked = 0
  serve({
    '/summary': summary(),
    '/alerts': () => {
      asked += 1
      return asked === 1
        ? Response.json({ items: [alert({ id: 2 })], next_cursor: 'abc' })
        : Response.json({ items: [alert({ id: 1, reason: 'Older one.' })], next_cursor: null })
    },
  })
  open('/alerts')
  await userEvent.click(await screen.findByRole('button', { name: 'Show older alerts' }))
  expect(await screen.findByText('Older one.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Show older alerts' })).not.toBeInTheDocument()
})

test('empty list explains itself', async () => {
  serve(page([]))
  open('/alerts')
  expect(await screen.findByText('No alerts in this replay yet')).toBeInTheDocument()
})

test('alerts are grouped by the day they began', async () => {
  serve({
    '/summary': summary(),
    '/alerts': {
      items: [
        alert({ id: 3 }),
        alert({ id: 2, opened_at: '2018-03-28T12:00:00Z' }),
        alert({ id: 1, opened_at: '2018-03-27T17:15:00Z' }),
      ],
      next_cursor: null,
    },
  })
  open('/alerts')
  const days = await screen.findAllByRole('heading', { level: 2 })
  expect(days.map((d) => d.textContent)).toEqual(['Wed 28 Mar', 'Tue 27 Mar'])
})

test('high usage shows how much came on top of the usual power', async () => {
  serve(page([alert({ kw: 331, usual_kw: 253 })]))
  open('/alerts')
  expect(await screen.findByText('78 kW more')).toBeInTheDocument()
})
