import type { Alert, FactoryDay, Forecasts, Point, Series } from '../lib/api'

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

/** The last hours before 14:15 on 28 March. Each list in `power` is one machine. */
export function factoryDay({
  slugs = ['pelletizer-1', 'pelletizer-2', 'exhaust-fan-1'],
  power = [
    [250, 240, 260, 200],
    [240, 230, 220, 210],
    [10, 10, 10, 10],
  ],
  simulated,
  expected = null,
}: {
  slugs?: string[]
  power?: (number | null)[][]
  simulated?: boolean[]
  expected?: number[] | null
} = {}): FactoryDay {
  const slots = power[0]!.length
  return {
    start: new Date(Date.parse('2018-03-28T14:15:00-03:00') - slots * 900_000).toISOString(),
    midnight: '2018-03-28T00:00:00-03:00',
    end: '2018-03-29T00:00:00-03:00',
    machines: power.map((kw, i) => ({
      slug: slugs[i]!,
      name: slugs[i]!.replace(/(^|-)(\w)/g, (_, gap, c) => (gap && ' ') + c.toUpperCase()),
      today_kwh: [2000, 1500, 100, 50][i]!,
      kw,
    })),
    simulated: simulated ?? Array(slots).fill(false),
    expected_kw: expected,
  }
}
