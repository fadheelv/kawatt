import { Cabinet } from '../components/Cabinet'
import { OpenAlert } from '../components/OpenAlert'
import { StateNotice } from '../components/StateNotice'
import { useFactoryDay, useSummary, type Estimate, type FactoryDay, type Summary } from '../lib/api'
import { expectedSoFar, machineColor } from '../lib/day'
import { formatCost, formatKwh, formatNumber, formatPercent, formatRupiah } from '../lib/format'

export function Overview() {
  const { data, isError } = useSummary()
  const day = useFactoryDay().data
  return (
    <>
      <StateNotice summary={data} failed={isError} />
      {!data && !isError && <p>Loading…</p>}
      {data?.state === 'waiting' && (
        <div className="inside rounded-lg p-6 sm:p-8">
          <h1 className="text-2xl font-bold">Waiting for data</h1>
          <p className="mt-2">A new replay is starting. The first readings arrive in seconds.</p>
        </div>
      )}
      {data && data.state !== 'waiting' && (
        <>
          <OpenAlert names={new Map(data.machines.map((m) => [m.slug, m.name]))} />
          <Cabinet summary={data} day={day} />
          <div className="mt-4 grid gap-x-12 gap-y-10 rounded-lg bg-panel p-5 sm:p-8 lg:grid-cols-[3fr_2fr]">
            <UsedToday summary={data} day={day} />
            <Tomorrow estimate={data.tomorrow} />
          </div>
        </>
      )}
    </>
  )
}

function UsedToday({ summary, day }: { summary: Summary; day?: FactoryDay }) {
  const { today, tariff_idr_per_kwh: tariff, factory_time: time } = summary
  const expected = day && time ? expectedSoFar(day, Date.parse(time)) : null
  return (
    <section>
      <h2 className="text-lg font-bold">Used today</h2>
      <p className="wider mt-1 text-4xl font-extrabold">{formatKwh(today.kwh)}</p>
      <div className="mt-2 flex flex-wrap gap-x-6 text-sm text-ink-soft">
        {expected !== null && <p>{`${formatKwh(expected)} was expected by now`}</p>}
        <p>{`${formatPercent(today.completeness)} of today's data received`}</p>
        {today.scenario && <p className="font-semibold text-closed">Includes simulated energy</p>}
        {tariff !== null && today.kwh !== null && (
          <p>{`About ${formatCost(today.kwh, tariff)} at ${formatRupiah(tariff)} per kWh`}</p>
        )}
      </div>
      {day && day.machines.length > 0 && <ByMachine day={day} />}
    </section>
  )
}

function ByMachine({ day }: { day: FactoryDay }) {
  const total = day.machines.reduce((sum, m) => sum + (m.today_kwh ?? 0), 0)
  const largest = Math.max(1, ...day.machines.map((m) => m.today_kwh ?? 0))
  const share = (kwh: number | null) => (total > 0 && kwh !== null ? kwh / total : 0)
  return (
    <ul aria-label="Energy used today by machine" className="mt-6 space-y-2.5">
      {day.machines.map(({ slug, name, today_kwh: kwh }) => (
        <li
          key={slug}
          className="grid grid-cols-[1fr_5.5rem_2.75rem] items-center gap-x-3 sm:grid-cols-[12.5rem_1fr_5.5rem_2.75rem]"
        >
          <span>{name}</span>
          <span
            className="order-last col-span-3 mt-1 h-2 sm:order-none sm:col-span-1 sm:mt-0 sm:h-4"
            aria-hidden="true"
          >
            <span
              className="block h-full min-w-0.5 rounded-r-sm"
              style={{ width: `${((kwh ?? 0) / largest) * 100}%`, background: machineColor(slug) }}
            />
          </span>
          <span className="text-right font-semibold whitespace-nowrap">{formatKwh(kwh)}</span>
          <span className="text-right text-sm text-ink-soft">{formatPercent(share(kwh))}</span>
        </li>
      ))}
    </ul>
  )
}

function Tomorrow({ estimate }: { estimate: Estimate | null }) {
  const range =
    estimate && estimate.low !== null && estimate.high !== null
      ? { low: estimate.low, high: estimate.high }
      : null
  return (
    <section>
      <h2 className="text-lg font-bold">Expected tomorrow</h2>
      <p className="wider mt-1 text-4xl font-extrabold">{formatKwh(estimate?.kwh ?? null)}</p>
      <p className="mt-2 text-sm text-ink-soft">
        {!estimate
          ? 'Not enough data yet'
          : range
            ? `Likely between ${formatNumber(range.low)} and ${formatNumber(range.high)} kWh`
            : 'Estimate'}
      </p>
      {estimate && range && <RangeBar kwh={estimate.kwh} {...range} />}
      <p className="mt-6 max-w-prose text-sm text-ink-soft">
        The average for the same weekday and hour in earlier weeks.
      </p>
    </section>
  )
}

function RangeBar({ kwh, low, high }: { kwh: number; low: number; high: number }) {
  const end = high * 1.08
  const at = (value: number) => `${(value / end) * 100}%`
  return (
    <div className="relative mt-8 h-4 border-b border-cabinet-dark" aria-hidden="true">
      <span
        className="absolute inset-y-0 bg-cabinet-dark"
        style={{ left: at(low), width: at(high - low) }}
      />
      <span className="absolute -top-2 -bottom-2 w-1 bg-ink" style={{ left: at(kwh) }} />
    </div>
  )
}
