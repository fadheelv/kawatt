import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { AlertList } from '../components/AlertList'
import { PowerChart } from '../components/PowerChart'
import { PowerGauge } from '../components/PowerGauge'
import { SimulatedLabel } from '../components/SimulatedLabel'
import { StateNotice } from '../components/StateNotice'
import { StatusBadge } from '../components/StatusBadge'
import {
  ApiError,
  useAlerts,
  useForecasts,
  useSeries,
  useSummary,
  type DayTotal,
  type Point,
  type Range,
} from '../lib/api'
import { machineColor } from '../lib/day'
import { formatDay, formatKw, formatKwh, formatNumber, formatPercent } from '../lib/format'
import { NotFound } from './NotFound'

const RANGES = [
  { key: '48h', label: '48 hours', ticks: 'hours' },
  { key: '7d', label: '7 days', ticks: 'days' },
  { key: 'feb', label: '19–23 Feb', ticks: 'days' },
] as const

const WEEK_MS = 7 * 24 * 3_600_000
const GAP_START = Date.parse('2018-02-24T00:00:00-03:00')
const GAP_END = Date.parse('2018-03-26T00:00:00-03:00')

function rangeFor(key: (typeof RANGES)[number]['key'], clock?: string | null): Range {
  if (key === 'feb') {
    const from = new Date(GAP_START - 5 * 24 * 3_600_000).toISOString()
    return { key, from, to: new Date(GAP_START).toISOString() }
  }
  if (key === '7d' && clock) {
    return { key, from: new Date(Date.parse(clock) - WEEK_MS).toISOString() }
  }
  return { key }
}

function reachesGap(points: Point[]): boolean {
  return points.some(({ ts }) => Date.parse(ts) >= GAP_START && Date.parse(ts) < GAP_END)
}

export function Machine() {
  const { slug = '' } = useParams()
  const [period, setPeriod] = useState<(typeof RANGES)[number]>(RANGES[0])
  const summary = useSummary()
  const series = useSeries(slug, rangeFor(period.key, summary.data?.factory_time))
  const alerts = useAlerts({ machine: slug }, 5)
  const forecasts = useForecasts()

  if (series.error instanceof ApiError && series.error.status === 404) {
    return <NotFound what="machine" />
  }
  const now = summary.data?.machines.find((m) => m.slug === slug)
  const forecast = forecasts.data?.items.find((f) => f.machine === slug)
  const waiting = summary.data?.state === 'waiting'
  const recent = alerts.data?.pages[0]?.items ?? []
  const color = machineColor(slug)
  const limit = series.data?.points.findLast((p) => p.upper_kw !== null)?.upper_kw ?? null
  return (
    <>
      <StateNotice summary={summary.data} failed={series.isError || summary.isError} />
      <nav aria-label="Machines" className="mb-4 flex gap-x-5 gap-y-1 overflow-x-auto text-sm">
        <Link to="/" className="py-1 whitespace-nowrap underline underline-offset-4">
          All machines
        </Link>
        {summary.data?.machines
          .filter((m) => m.slug !== slug)
          .map((m) => (
            <Link
              key={m.slug}
              to={`/machines/${m.slug}`}
              className="py-1 whitespace-nowrap text-ink-soft hover:text-ink hover:underline"
            >
              {m.name}
            </Link>
          ))}
      </nav>

      <div className="inside overflow-hidden rounded-lg">
        <div className="grid gap-x-12 gap-y-6 p-5 sm:p-8 lg:grid-cols-[1fr_auto]">
          <div>
            <h1 className="text-3xl leading-tight font-extrabold sm:text-5xl">
              {series.data?.name ?? now?.name ?? 'Machine'}
            </h1>
            {now && !waiting && (
              <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <StatusBadge status={now.status} />
                {now.scenario && <SimulatedLabel />}
              </span>
            )}
          </div>
          <dl className="flex flex-wrap gap-x-12 gap-y-4">
            <div>
              <dt className="text-sm text-ink-soft">Power now</dt>
              <dd className="wider text-3xl font-extrabold">{formatKw(now?.kw ?? null)}</dd>
            </div>
            <div>
              <dt className="text-sm text-ink-soft">Expected tomorrow</dt>
              <dd className="wider text-3xl font-extrabold">{formatKwh(forecast?.kwh ?? null)}</dd>
              {forecast && forecast.low !== null && forecast.high !== null && (
                <dd className="text-sm text-ink-soft">
                  {`Likely ${formatNumber(forecast.low)} to ${formatNumber(forecast.high)}`}
                </dd>
              )}
            </div>
          </dl>
        </div>
        {now && now.kw !== null && now.usual_kw !== null && !waiting && (
          <PowerGauge
            kw={now.kw}
            usual={now.usual_kw}
            limit={limit}
            color={
              now.status === 'high_usage'
                ? 'var(--color-high)'
                : now.status === 'off_hours'
                  ? 'var(--color-closed)'
                  : color
            }
          />
        )}

        <section aria-labelledby="power" className="p-5 sm:p-8">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="power" className="text-lg font-bold">
              Power in kW, factory time
            </h2>
            <div
              role="group"
              aria-label="Period"
              className="flex overflow-hidden rounded border border-cabinet-dark"
            >
              {RANGES.map((range) => (
                <button
                  key={range.key}
                  type="button"
                  aria-pressed={period.key === range.key}
                  onClick={() => setPeriod(range)}
                  className="cursor-pointer px-3 py-1.5 text-sm font-medium hover:bg-raised focus-visible:-outline-offset-2 aria-pressed:bg-ink aria-pressed:text-panel"
                >
                  {range.label}
                </button>
              ))}
            </div>
          </div>
          {series.data ? (
            series.data.points.length > 0 && !(waiting && period.key === '48h') ? (
              <>
                <PowerChart points={series.data.points} ticks={period.ticks} color={color} />
                {reachesGap(series.data.points) && (
                  <p className="mt-2 text-sm text-ink-soft">
                    The sensors recorded nothing from 24 February to 25 March.
                  </p>
                )}
              </>
            ) : (
              <p className="py-16 text-center text-ink-soft">Waiting for data</p>
            )
          ) : (
            <p className="py-16 text-center text-ink-soft">Loading…</p>
          )}
        </section>
      </div>

      <div className="mt-4 grid gap-x-12 gap-y-10 rounded-lg bg-panel p-5 sm:p-8 lg:grid-cols-2">
        <section aria-labelledby="recent">
          <h2 id="recent" className="text-lg font-bold">
            Recent alerts
          </h2>
          {recent.length > 0 ? (
            <>
              <AlertList alerts={recent} />
              <Link to={`/alerts?machine=${slug}`} className="underline underline-offset-4">
                All alerts for this machine
              </Link>
            </>
          ) : (
            <p className="mt-2 text-ink-soft">No alerts in this replay yet</p>
          )}
        </section>

        {!waiting && series.data && series.data.daily.length > 0 && (
          <EnergyByDay days={series.data.daily} color={color} />
        )}
      </div>
    </>
  )
}

function EnergyByDay({ days, color }: { days: DayTotal[]; color: string }) {
  const largest = Math.max(1, ...days.map((d) => d.kwh ?? 0))
  return (
    <section aria-labelledby="days">
      <h2 id="days" className="text-lg font-bold">
        Energy by day
      </h2>
      <table className="mt-3 w-full text-left">
        <thead className="text-sm">
          <tr>
            <th scope="col" className="py-2 pr-4 font-medium">
              Day
            </th>
            <th scope="col" className="hidden w-1/3 sm:table-cell">
              <span className="sr-only">Share of the largest day</span>
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">
              Energy
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Data received
            </th>
          </tr>
        </thead>
        <tbody>
          {[...days].reverse().map((d) => (
            <tr key={d.day} className="border-t border-cabinet">
              <th scope="row" className="py-2 pr-4 font-medium whitespace-nowrap">
                {formatDay(d.day)}
                {d.scenario && (
                  <span className="block text-sm font-semibold whitespace-normal text-closed">
                    Includes simulated energy
                  </span>
                )}
              </th>
              <td className="hidden pr-4 sm:table-cell" aria-hidden="true">
                <div
                  className="h-3 rounded-r-sm"
                  style={{ width: `${((d.kwh ?? 0) / largest) * 100}%`, background: color }}
                />
              </td>
              <td className="py-2 pr-4 text-right font-semibold whitespace-nowrap">
                {formatKwh(d.kwh)}
              </td>
              <td className="py-2 text-right">{formatPercent(d.completeness)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-sm text-ink-soft">
        Estimated 3-phase totals of the data received. Missing time is not filled in, so days below
        100% may have used more than shown.
      </p>
    </section>
  )
}
