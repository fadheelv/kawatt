import { readFileSync, readdirSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { AlertPage, FactoryDay, Forecasts, Series, Stats, Summary } from './api'

const read = <T>(name: string): T =>
  JSON.parse(readFileSync(`public/snapshot/${name}.json`, 'utf8')) as T

test('the snapshot covers every page at one moment', () => {
  const summary = read<Summary>('summary')
  expect(summary.state).toBe('running')
  expect(summary.machines).toHaveLength(6)
  expect(summary.open_alerts).toBeGreaterThan(0)
  expect(read<AlertPage>('alerts').next_cursor).toBeNull()
  expect(read<Forecasts>('forecasts').items).toHaveLength(7)
  const day = read<FactoryDay>('day')
  expect(Date.parse(day.start!) + 24 * 3_600_000).toBe(Date.parse(summary.factory_time!))
  expect(day.machines.every((m) => m.kw.length === 96)).toBe(true)
  expect(day.expected_kw).toHaveLength(24)
  expect(read<Stats>('stats').readings).toBeGreaterThan(0)
  for (const { slug } of summary.machines) {
    for (const range of ['48h', '7d', 'feb']) {
      const { points } = read<Series>(`series-${slug}-${range}`)
      expect(points.some((p) => p.kw !== null)).toBe(true)
    }
    const last = read<Series>(`series-${slug}-48h`).points.at(-1)!
    expect(Date.parse(last.ts) + 15 * 60_000).toBe(Date.parse(summary.factory_time!))
  }
  expect(readdirSync('public/snapshot')).toHaveLength(5 + 6 * 3)
})
