import type { Alert, Forecasts, Point, Series } from '../lib/api'

export function points(values: (number | null)[], simulated: number[] = []): Point[] {
  return values.map((kw, i) => ({
    ts: new Date(Date.UTC(2018, 2, 28, 12, i * 15)).toISOString(),
    kw,
    usual_kw: 60,
    upper_kw: 69,
    scenario: simulated.includes(i),
  }))
}

export function series(changes: Partial<Series> = {}): Series {
  return {
    slug: 'pelletizer-1',
    name: 'Pelletizer 1',
    points: points([60, 61, 62]),
    daily: [
      { day: '2018-03-27', kwh: 4100, completeness: 1, scenario: false },
      { day: '2018-03-28', kwh: null, completeness: 0, scenario: false },
    ],
    ...changes,
  }
}

export function alert(changes: Partial<Alert> = {}): Alert {
  return {
    id: 1,
    kind: 'high_usage',
    machine: 'pelletizer-1',
    opened_at: '2018-03-28T17:15:00Z',
    closed_at: null,
    kw: 78,
    usual_kw: 60,
    scenario: false,
    reason: '78 kW for 30 minutes, 30% above the usual 60 kW.',
    ...changes,
  }
}

export const forecasts: Forecasts = {
  day: '2018-03-29',
  model_version: 'weekday-hour-mean-1',
  items: [
    { machine: null, kwh: 9000, low: null, high: null },
    { machine: 'pelletizer-1', kwh: 4321, low: 4000, high: 4600 },
  ],
}
