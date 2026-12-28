import { useState } from 'react'
import { useParams } from 'react-router'
import { Link } from '../components/PageLink'
import { AlertList } from '../components/AlertList'
import { Stat } from '../components/Page'
import { PowerChart } from '../components/PowerChart'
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
import { SLOT_MS, machineColor } from '../lib/day'
import {
  formatDay,
  formatFactoryTime,
  formatKw,
  formatKwh,
  formatNumber,
  formatPercent,
} from '../lib/format'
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
  // Kept when the visitor changes the machine, to compare the same moment.
  const [lookedAt, setLookedAt] = useState<number | null>(null)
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
  const points = series.data?.points ?? []
  const slot =
    lookedAt === null || !points[0]
      ? -1
      : Math.floor((lookedAt - Date.parse(points[0].ts)) / SLOT_MS)
  const then = points[slot]
  const usual = then ? then.usual_kw : now?.usual_kw
  const time = then?.ts ?? summary.data?.factory_time
  return (
    <>
      <StateNotice summary={summary.data} failed={series.isError || summary.isError} />
      <nav aria-label="Machines" className="mb-6 flex gap-x-6 overflow-x-auto text-sm">
        <Link to="/" className="py-1 whitespace-nowrap underline-offset-6 hover:underline">
          All machines
        </Link>
        {summary.data?.machines.map((m) => (
          <Link
            key={m.slug}
            to={`/machines/${m.slug}`}
            aria-current={m.slug === slug ? 'page' : undefined}
            className="flex items-center gap-2 py-1 whitespace-nowrap underline-offset-6 hover:underline aria-[current=page]:font-semibold aria-[current=page]:underline"
          >
            <span className="size-2.5" style={{ background: machineColor(m.slug) }} />
            {m.name}
          </Link>
        ))}
      </nav>

      <div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-[1.5fr_1fr_1fr]">
          <div className="col-span-2 md:col-span-1">
            <h1 className="flex items-center gap-3 text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
              <span
                className="h-[0.8em] w-2 shrink-0"
                style={{ background: color, viewTransitionName: `color-${slug}` }}
                aria-hidden="true"
              />
              <span className="w-fit" style={{ viewTransitionName: `name-${slug}` }}>
                {series.data?.name ?? now?.name ?? 'Machine'}
              </span>
            </h1>
            {now && !waiting && (
              // The status is about now, so it is hidden while looking back.
              <span
                className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 ${then ? 'invisible' : ''}`}
              >
                <StatusBadge status={now.status} />
                {now.scenario && <SimulatedLabel />}
              </span>
            )}
          </div>
          <Stat
            testId="machine-power"
            label={then ? 'Power then' : 'Power now'}
            value={formatKw(then ? then.kw : (now?.kw ?? null))}
          >
            {/* Always there, so the chart stays still while the cursor crosses a gap. */}
            <p>{`usually ${usual == null ? '–' : formatNumber(usual)}`}</p>
            {time && !waiting && <p>{formatFactoryTime(time)}</p>}
          </Stat>
          <Stat label="Expected tomorrow" value={formatKwh(forecast?.kwh ?? null)}>
            {forecast && forecast.low !== null && forecast.high !== null && (
              <p>{`Likely between ${formatNumber(forecast.low)} and ${formatNumber(forecast.high)} kWh`}</p>
            )}
          </Stat>
        </div>
        <section aria-labelledby="power" className="mt-7">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-x-5">
              <h2 id="power" className="text-lg font-semibold">
                Power in kW
              </h2>
              {then ? (
                <button
                  type="button"
                  onClick={() => setLookedAt(null)}
                  className="cursor-pointer text-sm font-medium underline underline-offset-4"
                >
                  Back to now
                </button>
              ) : (
                <p className="text-sm text-ink-soft">Move along the chart to look back.</p>
              )}
            </div>
            <div
              role="group"
              aria-label="Period"
              className="flex overflow-hidden rounded-md border border-line-dark"
            >
              {RANGES.map((range) => (
                <button
                  key={range.key}
                  type="button"
                  aria-pressed={period.key === range.key}
                  onClick={() => {
                    setPeriod(range)
                    setLookedAt(null)
                  }}
                  className="cursor-pointer px-3 py-1 text-sm hover:bg-shade focus-visible:-outline-offset-2 aria-pressed:bg-ink aria-pressed:text-paper"
                >
                  {range.label}
                </button>
              ))}
            </div>
          </div>
          {series.data ? (
            series.data.points.length > 0 && !(waiting && period.key === '48h') ? (
              <>
                <PowerChart
                  key={period.key}
                  points={points}
                  ticks={period.ticks}
                  color={color}
                  lookedAt={lookedAt}
                  at={then ? slot : null}
                  onLook={setLookedAt}
                />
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
            <p className="h-[27rem] py-16 text-center text-ink-soft">Loading…</p>
          )}
        </section>
      </div>

      <div className="mt-12 grid gap-x-16 gap-y-12 lg:grid-cols-2">
        <section aria-labelledby="recent">
          <h2 id="recent" className="text-lg font-semibold">
            Recent alerts
          </h2>
          {recent.length > 0 ? (
            <>
              <p className="mt-1 mb-4 text-sm text-ink-soft">Times are factory time (Brazil).</p>
              <AlertList alerts={recent} />
              <Link
                to={`/alerts?machine=${slug}`}
                className="mt-5 inline-block font-medium underline underline-offset-4"
              >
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
      <h2 id="days" className="text-lg font-semibold">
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
            <tr key={d.day} className="border-t border-line">
              <th scope="row" className="py-2 pr-4 font-medium whitespace-nowrap">
                {formatDay(d.day)}
                {d.scenario && (
                  <span className="block text-sm font-normal whitespace-normal text-ink-soft">
                    Includes simulated energy
                  </span>
                )}
              </th>
              <td className="hidden pr-4 sm:table-cell" aria-hidden="true">
                <div
                  className="h-2.5"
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
