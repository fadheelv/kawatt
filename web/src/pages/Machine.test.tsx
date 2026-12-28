import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { alert, forecasts, points, series } from '../test/data'
import { open, serve, summary } from '../test/server'

const PATH = '/machines/pelletizer-1'

function routes(changes: Record<string, unknown> = {}) {
  return {
    '/summary': summary(),
    '/forecasts': forecasts,
    '/alerts': { items: [], next_cursor: null },
    [`${PATH}/series`]: series(),
    ...changes,
  }
}

test('shows power now, the forecast and energy by day', async () => {
  serve(routes())
  open(PATH)
  expect(await screen.findByRole('heading', { name: 'Pelletizer 1', level: 1 })).toBeInTheDocument()
  expect(await screen.findByText('60 kW')).toBeInTheDocument()
  expect(await screen.findByText('4,321 kWh')).toBeInTheDocument()
  const missing = (await screen.findByText('Wed 28 Mar')).closest('tr')!
  expect(within(missing).getByText('–')).toBeInTheDocument()
  expect(missing).toHaveTextContent('0%')
})

test('null points split the line', async () => {
  serve(routes({ [`${PATH}/series`]: series({ points: points([60, 61, null, null, 62, 63]) }) }))
  const { container } = open(PATH)
  const line = await waitFor(() => {
    const path = container.querySelector('.power-line path')
    expect(path).not.toBeNull()
    return path!
  })
  expect(line.getAttribute('d')!.match(/M/g)).toHaveLength(2)
})

test('simulated periods are labelled in the chart', async () => {
  serve(routes({ [`${PATH}/series`]: series({ points: points([60, 80, 80, 60], [1, 2]) }) }))
  open(PATH)
  expect(await screen.findByText('Simulated scenario')).toBeInTheDocument()
})

test('simulated power now and simulated days are labelled', async () => {
  const [first, ...rest] = summary().machines
  const daily = [
    { day: '2018-03-27', kwh: 4100, completeness: 1, scenario: true },
    { day: '2018-03-28', kwh: 3000, completeness: 1, scenario: false },
  ]
  serve(
    routes({
      '/summary': summary({ machines: [{ ...first!, scenario: true }, ...rest] }),
      [`${PATH}/series`]: series({ daily }),
    }),
  )
  open(PATH)
  expect(await screen.findByText('Simulated scenario')).toBeInTheDocument()
  expect((await screen.findByText('Tue 27 Mar')).closest('tr')).toHaveTextContent(
    'Includes simulated energy',
  )
  expect(screen.getByText('Wed 28 Mar').closest('tr')).not.toHaveTextContent('simulated')
})

test('a new replay says it is waiting for data', async () => {
  serve(
    routes({
      '/summary': summary({ state: 'waiting' }),
      [`${PATH}/series`]: series({ points: points([null, null]) }),
    }),
  )
  open(PATH)
  expect(await screen.findByText('Waiting for data')).toBeInTheDocument()
  expect(screen.queryByText('No readings in this period')).not.toBeInTheDocument()
  expect(screen.queryByText('Energy by day')).not.toBeInTheDocument()
})

test('a machine without a high-usage rule shows no alert limit', async () => {
  const flat = points([3, 3, 3]).map((p) => ({ ...p, upper_kw: null }))
  serve(routes({ [`${PATH}/series`]: series({ points: flat }) }))
  open(PATH)
  expect(await screen.findByText('Power')).toBeInTheDocument()
  expect(screen.queryByText('Alert limit')).not.toBeInTheDocument()
})

test('period without readings says so instead of drawing an empty chart', async () => {
  serve(routes({ [`${PATH}/series`]: series({ points: points([null, null]) }) }))
  open(PATH)
  expect(await screen.findByText('No readings in this period')).toBeInTheDocument()
})

test('range buttons ask for a longer period', async () => {
  const urls = serve(routes())
  open(PATH)
  await userEvent.click(await screen.findByRole('button', { name: '7 days' }))
  expect(screen.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true')
  await waitFor(() =>
    expect(urls.some((u) => u.searchParams.get('from') === '2018-03-21T17:15:00.000Z')).toBe(true),
  )
})

test('can show the last days recorded before the replay', async () => {
  const urls = serve(routes())
  open(PATH)
  await userEvent.click(await screen.findByRole('button', { name: '19–23 Feb' }))
  await waitFor(() => {
    const asked = urls.map((u) => [u.searchParams.get('from'), u.searchParams.get('to')])
    expect(asked).toContainEqual(['2018-02-19T03:00:00.000Z', '2018-02-24T03:00:00.000Z'])
  })
})

test('explains the month without recordings when the period reaches into it', async () => {
  const early = points([null, 60]).map((p) => ({ ...p, ts: p.ts.replace('03-28', '03-25') }))
  serve(routes({ [`${PATH}/series`]: series({ points: early }) }))
  open(PATH)
  expect(
    await screen.findByText('The sensors recorded nothing from 24 February to 25 March.'),
  ).toBeInTheDocument()
})

test('shows recent alerts for this machine only', async () => {
  const urls = serve(routes({ '/alerts': { items: [alert()], next_cursor: null } }))
  open(PATH)
  expect(await screen.findByText(/30% above the usual/)).toBeInTheDocument()
  expect(screen.getByText('Times are factory time (Brazil).')).toBeInTheDocument()
  const asked = urls.find((u) => u.pathname === '/alerts')!
  expect(asked.searchParams.get('machine')).toBe('pelletizer-1')
})

test('unknown machine shows a not-found message', async () => {
  serve({ '/summary': summary() })
  open('/machines/nope')
  expect(await screen.findByText("This machine doesn't exist")).toBeInTheDocument()
})

test('looking back along the chart shows the power at that time', async () => {
  serve(routes({ [`${PATH}/series`]: series({ points: points([42, 61, 62]) }) }))
  open(PATH)
  fireEvent.change(await screen.findByRole('slider'), { target: { value: 0 } })
  expect(screen.getByTestId('machine-power')).toHaveTextContent('42 kW')
  expect(screen.getByText('Power then')).toBeInTheDocument()
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Wed 28 Mar, 09:00: 42 kW')
  await userEvent.click(screen.getByRole('button', { name: 'Back to now' }))
  expect(screen.getByTestId('machine-power')).toHaveTextContent('60 kW')
})

test('a gap in the recording is not shown as zero while looking back', async () => {
  serve(routes({ [`${PATH}/series`]: series({ points: points([null, 61, 62]) }) }))
  open(PATH)
  fireEvent.change(await screen.findByRole('slider'), { target: { value: 0 } })
  expect(screen.getByTestId('machine-power')).toHaveTextContent('–')
  expect(screen.getByRole('slider')).toHaveAttribute(
    'aria-valuetext',
    'Wed 28 Mar, 09:00: No reading',
  )
})
