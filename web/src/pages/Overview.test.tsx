import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { alert, factoryDay } from '../test/data'
import { open, serve, summary } from '../test/server'

test('shows machines, totals and the demo banner', async () => {
  serve({ '/summary': summary({ open_alerts: 2 }) })
  open('/')
  const machine = await screen.findByRole('link', { name: /Pelletizer 1/ })
  expect(machine).toHaveTextContent('60 kW')
  expect(machine).toHaveTextContent('Normal')
  expect(machine).toHaveAttribute('href', '/machines/pelletizer-1')
  expect(screen.getByText('4,210 kWh')).toBeInTheDocument()
  expect(screen.getByText("98% of today's data received")).toBeInTheDocument()
  expect(screen.getByText('Wed 28 Mar, 14:15')).toBeInTheDocument()
  expect(screen.getByText(/Estimated 3-phase total/)).toBeInTheDocument()
  expect(
    screen.getByText('Public data from a factory in Brazil, replayed. Not live.'),
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '2 open alerts' })).toHaveAttribute('href', '/alerts')
})

test.each([
  ['off', 'Off'],
  ['high_usage', 'High usage'],
  ['off_hours', 'Running during closed hours'],
  ['offline', 'No sensor data'],
] as const)('status %s is written as %s', async (status, label) => {
  const machines = summary().machines.map((m) => ({ ...m, status }))
  serve({ '/summary': summary({ machines }) })
  open('/')
  const rows = await screen.findAllByRole('link', { name: /Pelletizer|Fan/ })
  expect(rows).toHaveLength(3)
  rows.forEach((row) => expect(row).toHaveTextContent(label))
})

test('simulated power and energy are labelled', async () => {
  const [first, ...rest] = summary().machines
  const today = { kwh: 4210.4, completeness: 0.98, scenario: true }
  serve({ '/summary': summary({ today, machines: [{ ...first!, scenario: true }, ...rest] }) })
  open('/')
  const simulated = await screen.findByRole('link', { name: /Pelletizer 1/ })
  expect(simulated).toHaveTextContent('Simulated scenario')
  expect(screen.getByRole('link', { name: /Pelletizer 2/ })).not.toHaveTextContent('Simulated')
  expect(screen.getAllByText('Includes simulated power')).toHaveLength(1)
  expect(screen.getAllByText('Includes simulated energy')).toHaveLength(1)
})

test('real data carries no simulated label', async () => {
  serve({ '/summary': summary() })
  open('/')
  await screen.findByText('4,210 kWh')
  expect(screen.queryByText(/simulated/i)).not.toBeInTheDocument()
})

test('null power renders – and not 0', async () => {
  const [first, ...rest] = summary().machines
  serve({ '/summary': summary({ machines: [{ ...first!, kw: null }, ...rest] }) })
  open('/')
  const row = await screen.findByRole('link', { name: /Pelletizer 1/ })
  expect(within(row).getByText('–')).toBeInTheDocument()
  expect(row).not.toHaveTextContent(/\b0 kW/)
})

test('waiting state shows no totals', async () => {
  serve({
    '/summary': summary({
      state: 'waiting',
      today: { kwh: null, completeness: 0, scenario: false },
      tomorrow: null,
    }),
  })
  open('/')
  expect(await screen.findByText('Waiting for data')).toBeInTheDocument()
  expect(screen.queryByText(/kWh/)).not.toBeInTheDocument()
  expect(screen.queryByText(/No sensor data/)).not.toBeInTheDocument()
})

test('stopped state shows last data time', async () => {
  serve({ '/summary': summary({ state: 'stopped' }) })
  open('/')
  expect(
    await screen.findByText('Demo paused. Last data: Wed 28 Mar, 14:15 factory time'),
  ).toBeInTheDocument()
  expect(screen.getByText('4,210 kWh')).toBeInTheDocument()
})

test('API failure keeps last values and shows retry notice', async () => {
  let broken = false
  serve({
    '/summary': () => {
      if (broken) throw new TypeError('Failed to fetch')
      return Response.json(summary())
    },
  })
  const { client } = open('/')
  await screen.findByText('4,210 kWh')
  expect(screen.queryByText("Can't reach the server. Retrying…")).not.toBeInTheDocument()
  broken = true
  await client.refetchQueries()
  expect(await screen.findByText("Can't reach the server. Retrying…")).toBeInTheDocument()
  expect(screen.getByText('4,210 kWh')).toBeInTheDocument()
})

test('API failure on the first visit shows the notice', async () => {
  serve({ '/summary': () => new Response('bad gateway', { status: 502 }) })
  open('/')
  expect(await screen.findByText("Can't reach the server. Retrying…")).toBeInTheDocument()
})

test('forecast shows its range', async () => {
  serve({ '/summary': summary() })
  open('/')
  expect(await screen.findByText('8,122 kWh')).toBeInTheDocument()
  expect(screen.getByText('Likely between 4,363 and 11,034 kWh')).toBeInTheDocument()
})

test('forecast without range shows one number marked as estimate', async () => {
  serve({ '/summary': summary({ tomorrow: { kwh: 8122.1, low: null, high: null } }) })
  open('/')
  expect(await screen.findByText('8,122 kWh')).toBeInTheDocument()
  expect(screen.getByText('Estimate')).toBeInTheDocument()
  expect(screen.queryByText(/Likely between/)).not.toBeInTheDocument()
})

test('cost is hidden without a tariff', async () => {
  serve({ '/summary': summary() })
  open('/')
  await screen.findByText('4,210 kWh')
  expect(screen.queryByText(/Rp/)).not.toBeInTheDocument()
})

test('cost shows the tariff it uses', async () => {
  serve({ '/summary': summary({ tariff_idr_per_kwh: 1000 }) })
  open('/')
  await waitFor(() =>
    expect(screen.getByText('About Rp 4,210,400 at Rp 1,000 per kWh')).toBeInTheDocument(),
  )
})

test('leaving a page works in browsers where scrollTo returns a promise', async () => {
  serve({ '/summary': summary() })
  const { unmount } = open('/')
  await screen.findByText('4,210 kWh')
  expect(() => unmount()).not.toThrow()
})

test('looking back changes the power of the factory and every machine', async () => {
  serve({ '/summary': summary(), '/factory/day': factoryDay() })
  open('/')
  const timeline = await screen.findByRole('slider', { name: 'Look back over the last 24 hours' })
  expect(screen.getByText('180 kW')).toBeInTheDocument()
  fireEvent.change(timeline, { target: { value: '0' } })
  expect(screen.getByTestId('factory-power')).toHaveTextContent('500 kW')
  expect(screen.getAllByText('Wed 28 Mar, 13:15')).not.toHaveLength(0)
  expect(timeline).toHaveAttribute('aria-valuetext', 'Wed 28 Mar, 13:15: 500 kW')
  const machine = screen.getByRole('link', { name: /Pelletizer 1/ })
  expect(machine).toHaveTextContent('250 kW')
  expect(machine).toHaveTextContent('50% of the factory')
  // The status is only known for now.
  expect(machine).not.toHaveTextContent('Normal')
  await userEvent.click(screen.getByRole('button', { name: 'Back to now' }))
  expect(screen.getByText('180 kW')).toBeInTheDocument()
  expect(machine).toHaveTextContent('Normal')
})

test('a machine without a reading at that time has no power, and neither has the total', async () => {
  const day = factoryDay({
    power: [
      [null, 240],
      [230, 220],
      [10, 10],
    ],
  })
  serve({ '/summary': summary(), '/factory/day': day })
  open('/')
  fireEvent.change(await screen.findByRole('slider'), { target: { value: '0' } })
  expect(await screen.findAllByText('Wed 28 Mar, 13:45')).not.toHaveLength(0)
  const machine = screen.getByRole('link', { name: /Pelletizer 1/ })
  expect(machine).toHaveTextContent('No reading')
  expect(screen.getByTestId('factory-power')).toHaveTextContent('–')
})

test('looking back at simulated time says so', async () => {
  const day = factoryDay({ simulated: [true, false, false, false] })
  serve({ '/summary': summary(), '/factory/day': day })
  open('/')
  fireEvent.change(await screen.findByRole('slider'), { target: { value: '0' } })
  expect(await screen.findByText('Includes simulated power')).toBeInTheDocument()
})

test('an open alert is explained on the overview', async () => {
  serve({
    '/summary': summary({ open_alerts: 1 }),
    '/alerts': { items: [alert({ scenario: true })], next_cursor: null },
  })
  open('/')
  const banner = await screen.findByRole('link', { name: /30% above the usual/ })
  expect(banner).toHaveTextContent('Pelletizer 1')
  expect(banner).toHaveTextContent('Simulated scenario')
  expect(banner).toHaveAttribute('href', '/machines/pelletizer-1')
})

test('a closed alert is not announced', async () => {
  serve({
    '/summary': summary(),
    '/alerts': { items: [alert({ closed_at: '2018-03-28T17:45:00Z' })], next_cursor: null },
  })
  open('/')
  await screen.findByText('4,210 kWh')
  expect(screen.queryByRole('link', { name: /30% above/ })).not.toBeInTheDocument()
})

test('shows which machine used the energy of today', async () => {
  serve({ '/summary': summary(), '/factory/day': factoryDay() })
  open('/')
  await screen.findByRole('slider')
  const first = screen.getByRole('link', { name: /Pelletizer 1/ })
  expect(first).toHaveTextContent('2,000 kWh')
  expect(first).toHaveTextContent('55% of today')
})

test('compares today with what was expected by now', async () => {
  const day = factoryDay({ expected: Array(24).fill(300) })
  serve({ '/summary': summary(), '/factory/day': day })
  open('/')
  // 14.25 hours of 300 kW.
  expect(await screen.findByText('4,275 kWh was expected by now')).toBeInTheDocument()
})

test('the overview works while the timeline is unavailable', async () => {
  serve({ '/summary': summary(), '/factory/day': () => new Response('', { status: 500 }) })
  open('/')
  expect(await screen.findByRole('link', { name: /Pelletizer 1/ })).toBeInTheDocument()
  expect(screen.queryByRole('slider')).not.toBeInTheDocument()
})

const allOff = () =>
  summary({ machines: summary().machines.map((m) => ({ ...m, kw: 0, status: 'off' as const })) })

test('says when the machines last ran, and shows that moment', async () => {
  const day = factoryDay({
    power: [
      [250, 0, 0, 0],
      [240, 0, 0, 0],
      [10, 0, 0, 0],
    ],
  })
  serve({ '/summary': allOff(), '/factory/day': day })
  open('/')
  const notice = (await screen.findByText('All machines are off.')).parentElement
  await waitFor(() => expect(notice).toHaveTextContent('They last ran on Wed 28 Mar, 13:15.'))
  await userEvent.click(screen.getByRole('button', { name: 'See that moment' }))
  expect(screen.getByTestId('factory-power')).toHaveTextContent('500 kW')
})

test('says so when no machine ran in the last 24 hours', async () => {
  const day = factoryDay({ power: [Array(4).fill(0), Array(4).fill(0), Array(4).fill(0)] })
  serve({ '/summary': allOff(), '/factory/day': day })
  open('/')
  expect(await screen.findByText(/They have not run in the last 24 hours\./)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'See that moment' })).not.toBeInTheDocument()
})

test('a sensor without data does not count as a machine that is off', async () => {
  const [first, ...rest] = allOff().machines
  const machines = [{ ...first!, kw: null, status: 'offline' as const }, ...rest]
  serve({ '/summary': summary({ machines }), '/factory/day': factoryDay() })
  open('/')
  await screen.findByRole('slider')
  expect(screen.queryByText(/All machines are off/)).not.toBeInTheDocument()
})

test('the chart shows the numbers of the chosen moment next to the cursor', async () => {
  serve({ '/summary': summary(), '/factory/day': factoryDay() })
  open('/')
  const timeline = await screen.findByRole('slider')
  expect(screen.queryByTestId('readout')).not.toBeInTheDocument()
  fireEvent.change(timeline, { target: { value: '0' } })
  const readout = screen.getByTestId('readout')
  expect(readout).toHaveTextContent('Wed 28 Mar, 13:15')
  expect(readout).toHaveTextContent('Total500 kW')
  expect(readout).toHaveTextContent('Pelletizer 1250 kW')
  expect(readout).toHaveTextContent('Fans and contactors10 kW')
})

afterEach(() => {
  vi.restoreAllMocks()
})

/** Playing follows the clock of the browser, so the tests turn it by hand. */
function clock() {
  let now = 0
  let id = 0
  const waiting = new Map<number, FrameRequestCallback>()
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((step) => {
    waiting.set(++id, step)
    return id
  })
  vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation((frame) => {
    waiting.delete(frame)
  })
  return (ms: number) =>
    act(() => {
      now += ms
      const steps = [...waiting.values()]
      waiting.clear()
      steps.forEach((step) => step(now))
    })
}

test('plays the last 24 hours and ends at the present', async () => {
  serve({ '/summary': summary(), '/factory/day': factoryDay() })
  open('/')
  const play = await screen.findByRole('button', { name: 'Play' })
  const pass = clock()
  fireEvent.click(play)
  pass(0)
  expect(screen.getByTestId('factory-power')).toHaveTextContent('500 kW')
  pass(130)
  expect(screen.getByTestId('factory-power')).toHaveTextContent('480 kW')
  pass(1000)
  expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
  expect(screen.getByTestId('factory-power')).toHaveTextContent('180 kW')
})

test('pausing keeps the moment', async () => {
  serve({ '/summary': summary(), '/factory/day': factoryDay() })
  open('/')
  const play = await screen.findByRole('button', { name: 'Play' })
  const pass = clock()
  fireEvent.click(play)
  pass(130)
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  pass(1000)
  expect(screen.getByTestId('factory-power')).toHaveTextContent('480 kW')
  expect(screen.getByRole('button', { name: 'Back to now' })).toBeInTheDocument()
})

test('says that the day has just begun instead of showing empty numbers', async () => {
  const day = factoryDay()
  const midnight = '2018-03-29T00:00:00-03:00'
  serve({
    '/summary': summary({
      factory_time: midnight,
      today: { kwh: null, completeness: 0, scenario: false },
    }),
    '/factory/day': { ...day, midnight },
  })
  open('/')
  expect(await screen.findByText('The day has just begun')).toBeInTheDocument()
  expect(screen.queryByText(/of today's data received/)).not.toBeInTheDocument()
})
