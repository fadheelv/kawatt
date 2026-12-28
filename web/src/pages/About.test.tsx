import { readFileSync, readdirSync } from 'node:fs'
import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import alerts from '../reports/alerts.json'
import forecast from '../reports/forecast.json'
import { open, serve } from '../test/server'

const percent = (share: number) => `${(share * 100).toFixed(1)}%`

test('credits the dataset and its licence', async () => {
  serve({})
  open('/about')
  const source = await screen.findByRole('link', { name: /IMDELD/ })
  expect(source).toHaveAttribute('href', 'https://doi.org/10.21227/cg5v-dk02')
  expect(screen.getByRole('link', { name: /Creative Commons Attribution/ })).toBeInTheDocument()
})

test('About shows values from the report files', async () => {
  serve({})
  open('/about')
  const fan = (await screen.findByRole('rowheader', { name: 'Exhaust Fan 1' })).closest('tr')!
  expect(fan).toHaveTextContent(percent(alerts['exhaust-fan-1'].demo.detected['+30%']))
  const boosting = screen.getByRole('rowheader', { name: 'Gradient boosting' }).closest('tr')!
  expect(boosting).toHaveTextContent(
    percent(forecast.series.factory.hourly_error.gradient_boosting),
  )
  expect(boosting).toHaveTextContent(percent(forecast.series.factory.daily_error.gradient_boosting))
})

test('says how the tests were done and what they cannot show', async () => {
  serve({})
  open('/about')
  expect(
    await screen.findByText(/two-hour periods in which the machine kept running/),
  ).toBeVisible()
  const fan = screen.getByRole('rowheader', { name: 'Exhaust Fan 1' }).closest('tr')!
  expect(fan).toHaveTextContent(percent(alerts['exhaust-fan-1'].demo.detected['+0%']))
  expect(screen.getByText(/16 of 17 test days/)).toBeVisible()
  expect(screen.getByText(/too few days/)).toBeVisible()
})

test('lists the limits', async () => {
  serve({})
  open('/about')
  expect(await screen.findByText(/one of three phases/)).toBeInTheDocument()
  expect(screen.getByText(/40% of the period/)).toBeInTheDocument()
  expect(screen.getByText(/no fault labels/)).toBeInTheDocument()
  expect(screen.getByText(/far too high on Good Friday/)).toBeInTheDocument()
})

test('report copies match the analysis output', () => {
  for (const name of readdirSync('../analysis/reports')) {
    const read = (folder: string) => JSON.parse(readFileSync(`${folder}/${name}`, 'utf8'))
    expect(read('src/reports'), name).toEqual(read('../analysis/reports'))
  }
})

test('the written conclusions still match the numbers', () => {
  const { hourly_error, daily_error, range_contained_actual } = forecast.series.factory
  expect(hourly_error.weekday_hour_mean).toBe(Math.min(...Object.values(hourly_error)))
  expect(daily_error.gradient_boosting).toBe(Math.min(...Object.values(daily_error)))
  expect(range_contained_actual).toBeGreaterThan(0.8)
  expect(alerts['contactor-1'].demo.detected['+30%']).toBeLessThan(0.5)
  expect(alerts['contactor-2'].demo.detected['+30%']).toBeLessThan(0.5)
})
