import { useState } from 'react'
import { Link } from 'react-router'
import type { FactoryDay, Summary } from '../lib/api'
import {
  groupPower,
  hasPower,
  machineColor,
  slotAt,
  slotCount,
  slotTime,
  totalAt,
} from '../lib/day'
import { formatFactoryTime, formatKw, formatNumber, formatPercent } from '../lib/format'
import { DayChart } from './DayChart'
import { SimulatedLabel } from './SimulatedLabel'
import { Sparkline } from './Sparkline'
import { StatusBadge } from './StatusBadge'
import { WireFan, type Load } from './WireFan'

const ROW = 66

/** The whole factory at one moment: now, or any time in the last 24 hours. */
export function Cabinet({ summary, day }: { summary: Summary; day?: FactoryDay }) {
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
  const simulated = past ? timeline!.simulated[at] : summary.machines.some((m) => m.scenario)
  const time = past ? new Date(slotTime(timeline!, at)).toISOString() : summary.factory_time

  return (
    <section className="inside overflow-hidden rounded-lg">
      <div className="grid lg:grid-cols-[20rem_1fr]">
        <div className="flex flex-col justify-center p-5 pb-3 sm:px-8 sm:py-5 lg:pr-0">
          <h1 className="text-lg font-bold tracking-normal">Factory power</h1>
          {time && (
            <p className="text-sm text-ink-soft">
              <time dateTime={time}>{formatFactoryTime(time)}</time> factory time
            </p>
          )}
          <p
            data-testid="factory-power"
            className="wider mt-4 text-[min(3.75rem,15vw)] leading-none font-extrabold whitespace-nowrap"
          >
            {formatKw(total)}
          </p>
          <p className="mt-3 text-sm text-ink-soft">Estimated 3-phase total of six machines</p>
          <p className="min-h-5 text-sm font-semibold text-closed">
            {simulated && 'Includes simulated power'}
          </p>
          <p className="mt-3 min-h-8">
            {past ? (
              <button
                type="button"
                onClick={() => setLookedAt(null)}
                className="cursor-pointer rounded bg-ink px-3 py-1 text-sm font-semibold text-panel"
              >
                Back to now
              </button>
            ) : (
              <Link
                to="/alerts"
                className={`underline underline-offset-4 ${summary.open_alerts ? 'font-semibold text-high' : ''}`}
              >
                {summary.open_alerts
                  ? `${summary.open_alerts} open ${summary.open_alerts === 1 ? 'alert' : 'alerts'}`
                  : 'No open alerts'}
              </Link>
            )}
          </p>
        </div>

        <div className="fan relative sm:py-3">
          <div className="absolute left-0 w-(--fan) lg:border-l-4 lg:border-ink">
            <WireFan
              loads={loads}
              scaleKw={scaleKw}
              row={ROW}
              live={!past && summary.state === 'running'}
            />
          </div>
          <h2 className="sr-only">Machines</h2>
          <ul className="ml-(--fan)">
            {summary.machines.map((machine, i) => {
              const { kw, color } = loads[i]!
              const history = powerOf(machine.slug)
              return (
                <li key={machine.slug} style={{ height: ROW }}>
                  <Link
                    to={`/machines/${machine.slug}`}
                    className="grid h-full grid-cols-[1fr_auto] items-center gap-x-4 rounded-l pr-5 pl-3 hover:bg-raised sm:grid-cols-[1fr_120px_6.5rem] sm:gap-x-6 sm:pr-8 sm:pl-4"
                  >
                    <span className="min-w-0">
                      <span className="block text-[15px] leading-tight font-semibold sm:text-lg">
                        {machine.name}
                      </span>
                      <span className="flex flex-wrap items-center gap-x-3 leading-tight">
                        {past ? (
                          <span className="text-sm text-ink-soft">{share(kw, total)}</span>
                        ) : (
                          <>
                            <StatusBadge status={machine.status} />
                            {machine.scenario && <SimulatedLabel />}
                          </>
                        )}
                      </span>
                    </span>
                    <span className="hidden sm:block">
                      {history && <Sparkline kw={history} color={color} at={at} />}
                    </span>
                    <span className="text-right">
                      <span className="wide block text-lg leading-tight font-bold whitespace-nowrap">
                        {formatKw(kw)}
                      </span>
                      {machine.usual_kw !== null && (
                        <span className="text-sm whitespace-nowrap text-ink-soft">
                          {`usually ${formatNumber(machine.usual_kw)}`}
                        </span>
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
        <div className="border-t border-cabinet p-5 sm:px-8 sm:pt-4 sm:pb-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
            <h2 className="font-bold">
              Power in kW{' '}
              <span className="font-normal text-ink-soft">
                Move along the chart to look back in time.
              </span>
            </h2>
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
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
                  <span className="h-1.5 w-5 bg-closed" aria-hidden="true" />
                  Includes a simulation
                </li>
              )}
            </ul>
          </div>
          <DayChart
            day={timeline}
            at={at}
            onLook={(slot) => setLookedAt(slot === null ? null : slotTime(timeline, slot))}
          />
        </div>
      )}
    </section>
  )
}

function share(kw: number | null, total: number | null): string {
  if (kw === null) return 'No reading'
  if (!hasPower(kw)) return 'Off'
  return total === null ? '' : `${formatPercent(kw / total)} of the factory`
}
