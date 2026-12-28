import { Link } from 'react-router'
import { SimulatedLabel } from '../components/SimulatedLabel'
import { StateNotice } from '../components/StateNotice'
import { StatusBadge } from '../components/StatusBadge'
import { Wire } from '../components/Wire'
import { useSummary, type MachineNow, type Summary } from '../lib/api'
import {
  formatCost,
  formatFactoryTime,
  formatKw,
  formatKwh,
  formatNumber,
  formatPercent,
  formatRupiah,
} from '../lib/format'

export function Overview() {
  const { data, isError } = useSummary()
  return (
    <>
      <StateNotice summary={data} failed={isError} />
      {!data && !isError && <p>Loading…</p>}
      {data?.state === 'waiting' && (
        <div className="rounded-md bg-panel p-6 sm:p-8">
          <h1 className="text-2xl font-bold">Waiting for data</h1>
          <p className="mt-2">A new replay is starting. The first readings arrive in seconds.</p>
        </div>
      )}
      {data && data.state !== 'waiting' && (
        <div className="grid overflow-hidden rounded-md bg-panel md:grid-cols-[17rem_1fr]">
          <Supply summary={data} />
          <Branches machines={data.machines} />
        </div>
      )}
    </>
  )
}

function Supply({ summary }: { summary: Summary }) {
  const { today, tomorrow, tariff_idr_per_kwh: tariff } = summary
  const powers = summary.machines.map((m) => m.kw)
  const complete = powers.every((kw) => kw !== null)
  const total = complete ? powers.reduce<number>((sum, kw) => sum + (kw ?? 0), 0) : null
  return (
    <section className="flex flex-col gap-6 p-5 sm:p-7">
      <div>
        <h1 className="text-xl font-bold">Factory power</h1>
        {summary.factory_time && (
          <p className="text-sm text-ink-soft">
            <time dateTime={summary.factory_time}>{formatFactoryTime(summary.factory_time)}</time>{' '}
            factory time
          </p>
        )}
        <p className="wide mt-3 text-5xl font-extrabold tracking-tight">{formatKw(total)}</p>
        {summary.machines.some((m) => m.scenario) && (
          <p className="text-sm font-semibold text-closed">Includes simulated power</p>
        )}
        <p className="mt-1 text-sm text-ink-soft">Estimated 3-phase total of six machines</p>
      </div>
      <dl className="grid grid-cols-2 gap-5 md:grid-cols-1">
        <div>
          <dt className="text-sm">Used today</dt>
          <dd className="text-2xl font-bold">{formatKwh(today.kwh)}</dd>
          <dd className="text-sm text-ink-soft">
            {`${formatPercent(today.completeness)} of today's data received`}
          </dd>
          {today.scenario && (
            <dd className="text-sm font-semibold text-closed">Includes simulated energy</dd>
          )}
          {tariff !== null && today.kwh !== null && (
            <dd className="text-sm text-ink-soft">
              {`About ${formatCost(today.kwh, tariff)} at ${formatRupiah(tariff)} per kWh`}
            </dd>
          )}
        </div>
        <div>
          <dt className="text-sm">Expected tomorrow</dt>
          <dd className="text-2xl font-bold">{formatKwh(tomorrow?.kwh ?? null)}</dd>
          <dd className="text-sm text-ink-soft">
            {!tomorrow
              ? 'Not enough data yet'
              : tomorrow.low === null || tomorrow.high === null
                ? 'Estimate'
                : `Likely between ${formatNumber(tomorrow.low)} and ${formatNumber(tomorrow.high)} kWh`}
          </dd>
        </div>
      </dl>
      <p>
        {summary.open_alerts > 0 ? (
          <Link to="/alerts" className="font-semibold text-high underline underline-offset-4">
            {`${summary.open_alerts} open ${summary.open_alerts === 1 ? 'alert' : 'alerts'}`}
          </Link>
        ) : (
          <Link to="/alerts" className="underline underline-offset-4">
            No open alerts
          </Link>
        )}
      </p>
    </section>
  )
}

function Branches({ machines }: { machines: MachineNow[] }) {
  const largestKw = Math.max(1, ...machines.map((m) => m.kw ?? 0))
  return (
    <section aria-labelledby="machines" className="pb-5 pl-5 sm:pl-7 md:pt-7 md:pl-0">
      <h2 id="machines" className="sr-only">
        Machines
      </h2>
      <ul className="border-l-[10px] border-wire">
        {machines.map((machine) => (
          <li key={machine.slug}>
            <Link
              to={`/machines/${machine.slug}`}
              className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-x-3 py-3 pr-5 hover:bg-white sm:grid-cols-[8rem_1fr_auto] sm:gap-x-5 sm:py-4 sm:pr-7"
            >
              <Wire machine={machine} largestKw={largestKw} />
              <span>
                <span className="block text-lg leading-tight font-semibold">{machine.name}</span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <StatusBadge status={machine.status} />
                  {machine.scenario && <SimulatedLabel />}
                </span>
              </span>
              <span className="text-right">
                <span className="block text-lg leading-tight font-bold whitespace-nowrap">
                  {formatKw(machine.kw)}
                </span>
                {machine.usual_kw !== null && (
                  <span className="text-sm whitespace-nowrap text-ink-soft">
                    {`usually ${formatNumber(machine.usual_kw)}`}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 pr-5 text-sm text-ink-soft md:pl-5">
        Thicker wires carry more power. “Usually” is the median while the machine runs.
      </p>
    </section>
  )
}
