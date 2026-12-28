import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { alert, factoryDay } from '../test/data'
import { open, serve, summary } from '../test/server'

const stats = { replay_from: '2018-03-26T09:00:00-03:00', readings: 43042, slots: 2878, alerts: 5 }

test('shows what the pipeline has handled so far', async () => {
  serve({ '/summary': summary(), '/stats': stats, '/factory/day': factoryDay() })
  open('/how-it-works')
  expect(await screen.findByText('43,042')).toBeInTheDocument()
  expect(screen.getByText('2,878')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'How it works', level: 1 })).toBeInTheDocument()
})

test('follows one real reading to its energy', async () => {
  const day = factoryDay({
    power: [
      [240, 240],
      [0, 0],
      [10, 10],
    ],
  })
  serve({ '/summary': summary(), '/stats': stats, '/factory/day': day })
  open('/how-it-works')
  const example = await screen.findByTestId('worked-example')
  expect(example).toHaveTextContent('80 kW')
  expect(example).toHaveTextContent('240 kW')
  expect(example).toHaveTextContent('60 kWh')
})

test('shows the latest alert and the real answer of the API', async () => {
  serve({
    '/summary': summary(),
    '/stats': stats,
    '/factory/day': factoryDay({ expected: Array(24).fill(300) }),
    '/alerts': { items: [alert()], next_cursor: null },
  })
  open('/how-it-works')
  expect(await screen.findByText(/30% above the usual/)).toBeInTheDocument()
  expect(await screen.findByText(/"kwh": 4210.4/)).toBeInTheDocument()
  expect(await screen.findByText('7,200 kWh expected on Wed 28 Mar')).toBeInTheDocument()
})

test('explains itself without the server', async () => {
  serve({ '/summary': summary() })
  open('/how-it-works')
  expect(await screen.findByText(/Sending a batch twice/)).toBeInTheDocument()
  expect(screen.queryByTestId('worked-example')).not.toBeInTheDocument()
})

test('links to the source code', async () => {
  serve({ '/summary': summary() })
  open('/how-it-works')
  const links = await screen.findAllByRole('link', { name: /source code/i })
  expect(links[0]).toHaveAttribute('href', 'https://github.com/fadheelv/kawatt')
})
