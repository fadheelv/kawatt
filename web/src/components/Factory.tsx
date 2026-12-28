import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { FactoryDay, Summary } from '../lib/api'
import {
  expectedSoFar,
  groupPower,
  hasPower,
  lastRunning,
  machineColor,
  slotAt,
  slotCount,
  slotTime,
  totalAt,
} from '../lib/day'
import {
  formatCost,
  formatFactoryTime,
  formatKw,
  formatKwh,
  formatNumber,
  formatPercent,
  formatRupiah,
} from '../lib/format'
import { DayChart } from './DayChart'
import { SimulatedLabel } from './SimulatedLabel'
import { StatusBadge } from './StatusBadge'
import { WireFan, type Load } from './WireFan'

const ROW = 66

/** The whole factory at one moment: now, or any time in the last 24 hours. */
export function Factory({ summary, day }: { summary: Summary; day?: FactoryDay }) {
  // A time and not a slot, so the moment stays the same when new data moves the window.
  const [lookedAt, setLookedAt] = useState<number | null>(null)
  const timeline = day && slotCount(day) > 0 ? day : undefined
  const at = timeline && lookedAt !== null ? slotAt(timeline, lookedAt) : null
  const past = at !== null

  const powerOf = (slug: string) => timeline?.machines.find((m) => m.slug === slug)?.kw
  const loads: Load[] = summary.machines.map(({ slug, kw, status }) => ({
    slug,
    color: machineColor(slug),
    kw: past ? (powerOf(slug)?.[at] ?? null) : kw,
    status: past ? undefined : status,
  }))
  const known = loads.every((l) => l.kw !== null)
  const total = past
    ? totalAt(timeline!, at)
    : known
      ? loads.reduce((sum, l) => sum + (l.kw ?? 0), 0)
      : null
  // A fixed scale: a quiet evening has thin wires, not the same picture as a busy morning.
  const usual = summary.machines.reduce((sum, m) => sum + (m.usual_kw ?? 0), 0)
  const scaleKw = Math.max(1, usual, total ?? 0)
  const allOff = summary.machines.every((m) => m.kw !== null && !hasPower(m.kw))
  const simulated = past ? timeline!.simulated[at] : summary.machines.some((m) => m.scenario)
  const time = past ? new Date(slotTime(timeline!, at)).toISOString() : summary.factory_time

  const { today, tomorrow, tariff_idr_per_kwh: tariff, factory_time: clock } = summary
  const expected = timeline && clock ? expectedSoFar(timeline, Date.parse(clock)) : null
  const energyOf = (slug: string) =>
    timeline?.machines.find((m) => m.slug === slug)?.today_kwh ?? null
  const energy = timeline?.machines.reduce((sum, m) => sum + (m.today_kwh ?? 0), 0) ?? 0

  return (
    <>
      {allOff && <AllOff day={timeline} onLook={setLookedAt} />}
      <div className="grid gap-y-8 lg:grid-cols-[17rem_1fr]">
        <div className="grid content-between gap-x-6 gap-y-6 grid-cols-2 sm:grid-cols-3 lg:grid-cols-1">
          <section className="col-span-2 sm:col-span-1">
            <h1 className="font-semibold">Factory power</h1>
            <p
              data-testid="factory-power"
              className="text-5xl leading-tight font-semibold whitespace-nowrap"
            >
              {formatKw(total)}
            </p>
            {time && (
              <Note>
                <time dateTime={time}>{formatFactoryTime(time)}</time> factory time
              </Note>
            )}
            <p className="mt-1 min-h-8">
              {past ? (
                <button
                  type="button"
                  onClick={() => setLookedAt(null)}
                  className="cursor-pointer font-semibold underline underline-offset-4"
                >
                  Back to now
                </button>
              ) : (
                <Link
                  to="/alerts"
                  className={`underline underline-offset-4 ${summary.open_alerts ? 'font-semibold text-alert' : ''}`}
                >
                  {summary.open_alerts
                    ? `${summary.open_alerts} open ${summary.open_alerts === 1 ? 'alert' : 'alerts'}`
                    : 'No open alerts'}
                </Link>
              )}
            </p>
            {/* Keeps its height, so the chart stays still while the visitor moves along it. */}
            <div className="min-h-5">{simulated && <Note>Includes simulated power</Note>}</div>
          </section>
          <section>
            <h2 className="font-semibold">Used today</h2>
            <p className="text-2xl leading-tight font-semibold sm:text-3xl">
              {formatKwh(today.kwh)}
            </p>
            {expected !== null && <Note>{`${formatKwh(expected)} was expected by now`}</Note>}
            <Note>{`${formatPercent(today.completeness)} of today's data received`}</Note>
            {today.scenario && <Note>Includes simulated energy</Note>}
            {tariff !== null && today.kwh !== null && (
              <Note>{`About ${formatCost(today.kwh, tariff)} at ${formatRupiah(tariff)} per kWh`}</Note>
            )}
          </section>
          <section>
            <h2 className="font-semibold">Expected tomorrow</h2>
            <p className="text-2xl leading-tight font-semibold sm:text-3xl">
              {formatKwh(tomorrow?.kwh ?? null)}
            </p>
            <Note>
              {!tomorrow
                ? 'Not enough data yet'
                : tomorrow.low !== null && tomorrow.high !== null
                  ? `Likely between ${formatNumber(tomorrow.low)} and ${formatNumber(tomorrow.high)} kWh`
                  : 'Estimate'}
            </Note>
          </section>
        </div>

        <div className="fan relative">
          <div className="absolute left-0 w-(--fan) border-l-3 border-ink">
            <WireFan loads={loads} scaleKw={scaleKw} row={ROW} />
          </div>
          <h2 className="sr-only">Machines</h2>
          <ul className="ml-(--fan)">
            {summary.machines.map((machine, i) => {
              const { kw } = loads[i]!
              const used = energyOf(machine.slug)
              return (
                <li key={machine.slug} style={{ height: ROW }}>
                  <Link
                    to={`/machines/${machine.slug}`}
                    className="group grid h-full grid-cols-[1fr_auto] items-center gap-x-4 pl-3 hover:bg-shade sm:grid-cols-[1fr_7rem_7rem] sm:px-4"
                  >
                    <span className="min-w-0 leading-snug">
                      <span className="block font-semibold group-hover:underline">
                        {machine.name}
                      </span>
                      <span className="flex flex-wrap items-center gap-x-3">
                        {past ? (
                          <Small>{share(kw, total)}</Small>
                        ) : (
                          <>
                            <StatusBadge status={machine.status} />
                            {machine.scenario && <SimulatedLabel />}
                          </>
                        )}
                      </span>
                    </span>
                    <span className="hidden text-right leading-snug sm:block">
                      {used !== null && (
                        <>
                          <span className="block">{formatKwh(used)}</span>
                          <Small>{`${formatPercent(energy > 0 ? used / energy : 0)} of today`}</Small>
                        </>
                      )}
                    </span>
                    <span className="text-right leading-snug whitespace-nowrap">
                      <span className="block font-semibold">{formatKw(kw)}</span>
                      {machine.usual_kw !== null && (
                        <Small>{`usually ${formatNumber(machine.usual_kw)}`}</Small>
                      )}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      </div>

      {timeline && (
        <section className="mt-12">
          <h2 className="font-semibold">Power in kW, last 24 hours</h2>
          <p className="text-ink-soft">Move along the chart to look back in time.</p>
          <ul className="mt-3 mb-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {groupPower(timeline).map((g) => (
              <li key={g.key} className="flex items-center gap-2">
                <span className="size-3" style={{ background: g.color }} aria-hidden="true" />
                {g.name}
              </li>
            ))}
            {timeline.expected_kw && (
              <li className="flex items-center gap-2">
                <span className="w-5 border-t-2 border-dashed border-ink" aria-hidden="true" />
                Expected
              </li>
            )}
            {timeline.simulated.includes(true) && (
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-5 bg-line-dark" aria-hidden="true" />
                Includes a simulation
              </li>
            )}
          </ul>
          <DayChart
            day={timeline}
            at={at}
            onLook={(slot) => setLookedAt(slot === null ? null : slotTime(timeline, slot))}
          />
        </section>
      )}
      <p className="mt-4 text-sm text-ink-soft">
        Estimated 3-phase total of six machines. The sensors measured one phase.
      </p>
    </>
  )
}

/** Without this, a page full of zeros looks broken. */
function AllOff({ day, onLook }: { day?: FactoryDay; onLook: (time: number) => void }) {
  const slot = day ? lastRunning(day) : null
  const time = day && slot !== null ? slotTime(day, slot) : null
  return (
    <p className="mb-8 border-y border-line py-3">
      <span className="font-semibold">All machines are off.</span>
      {time !== null && ` They last ran on ${formatFactoryTime(new Date(time).toISOString())}.`}
      {day && time === null && ' They have not run in the last 24 hours.'} Time passes faster in
      this demo until one starts.{' '}
      {time !== null && (
        <button
          type="button"
          onClick={() => onLook(time)}
          className="cursor-pointer font-semibold underline underline-offset-4"
        >
          See that moment
        </button>
      )}
    </p>
  )
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-sm text-ink-soft">{children}</p>
}

function Small({ children }: { children: ReactNode }) {
  return <span className="text-sm text-ink-soft">{children}</span>
}

function share(kw: number | null, total: number | null): string {
  if (kw === null) return 'No reading'
  if (!hasPower(kw)) return 'Off'
  return total === null ? '' : `${formatPercent(kw / total)} of the factory`
}
