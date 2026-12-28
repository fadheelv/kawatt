import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { FactoryDay, Summary } from '../lib/api'
import {
  expectedSoFar,
  groupPower,
  SLOT_MS,
  hasPower,
  lastRunning,
  machineColor,
  slotAt,
  slotCount,
  slotTime,
  totalAt,
  wiresFrom,
  peakKw,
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
import { useEased } from '../lib/useEased'
import { useMedia } from '../lib/useMedia'
import { useWidth } from '../lib/useWidth'
import { DayChart } from './DayChart'
import { Stat } from './Page'
import { SimulatedLabel } from './SimulatedLabel'
import { StatusBadge } from './StatusBadge'
import { Wires, type Load } from './Wires'

const ROW = 60
/** On a short laptop screen, so that the chart and its times still fit. */
const SHORT_ROW = 46
/** On a small phone, where a name and its labels need more lines. */
const TALL_ROW = 92
const SMALL = 340
const SHORT = '(max-height: 800px)'
const HEAD = 44
const WIDE = 920
/** Thickness of a wire at its machine, compared with the stack it leaves. */
const TAPER = 0.24
/** Real milliseconds for 15 minutes while playing. */
const PLAY_MS = 125

/** The whole factory at one moment: now, or any time in the last 24 hours. */
export function Factory({ summary, day }: { summary: Summary; day?: FactoryDay }) {
  // A time and not a slot, so the moment stays the same when new data moves the window.
  const [lookedAt, setLookedAt] = useState<number | null>(null)
  const [playing, setPlaying] = useState<{ from: number; since: number } | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  const [ref, width] = useWidth<HTMLDivElement>()
  const wide = width >= WIDE
  const short = useMedia(SHORT)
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

  useEffect(() => {
    if (!playing || !timeline) return
    let frame = requestAnimationFrame(function step(clock) {
      const passed = Math.max(0, clock - playing.since)
      const time = Math.max(slotTime(timeline, 0), playing.from + (passed / PLAY_MS) * SLOT_MS)
      const ended = time >= slotTime(timeline, slotCount(timeline) - 1)
      setLookedAt(ended ? null : time)
      if (ended) setPlaying(null)
      else frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, timeline])

  function look(time: number | null) {
    setPlaying(null)
    setLookedAt(time)
  }

  const row = width < SMALL ? TALL_ROW : wide && short ? SHORT_ROW : ROW
  // While the chart is there, the wires continue its stack. Otherwise they start as a bundle.
  const rows = summary.machines.length * row
  const joined = wide && timeline !== undefined
  const usual = summary.machines.reduce((sum, m) => sum + (m.usual_kw ?? 0), 0)
  const target = joined
    ? summary.machines.map((m) => powerOf(m.slug)?.[at ?? slotCount(timeline) - 1] ?? null)
    : loads.map((l) => l.kw)
  const present = timeline ? slotTime(timeline, slotCount(timeline)) / SLOT_MS : 0
  const [now = 0, cursor = 0, max = 1, ...shown] = useEased([
    present,
    past ? lookedAt! / SLOT_MS : present,
    timeline ? peakKw(timeline) : 1,
    ...target.map((kw) => kw ?? 0),
  ])
  const drawnTotal = shown.reduce((sum, kw) => sum + kw, 0)
  const pxPerKw = joined ? rows / max : (row * 1.2) / Math.max(1, usual, drawnTotal)
  const stack = shown.reduce<number>((sum, kw) => sum + (hasPower(kw) ? kw : 0), 0)
  const wires = wiresFrom(shown, {
    pxPerKw,
    base: joined ? rows : (rows + stack * pxPerKw) / 2,
    row,
    taper: joined ? TAPER : 1,
  })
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
      {allOff && <AllOff day={timeline} onLook={look} />}
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-[1.5fr_1fr_1fr]">
        <div className="col-span-2 md:col-span-1">
          <Stat
            large
            testId="factory-power"
            label={
              <div className="flex flex-wrap items-baseline gap-x-4">
                <h1>Factory power</h1>
                {past ? (
                  <button
                    type="button"
                    onClick={() => look(null)}
                    className="cursor-pointer underline underline-offset-4"
                  >
                    Back to now
                  </button>
                ) : (
                  <Link
                    to="/alerts"
                    className={`underline underline-offset-4 ${summary.open_alerts ? 'text-alert' : ''}`}
                  >
                    {summary.open_alerts
                      ? `${summary.open_alerts} open ${summary.open_alerts === 1 ? 'alert' : 'alerts'}`
                      : 'No open alerts'}
                  </Link>
                )}
              </div>
            }
            value={formatKw(total)}
          >
            {/* Two lines on a phone, so the chart stays still while the visitor moves along it. */}
            <p className="flex min-h-10 flex-wrap content-start gap-x-4 sm:min-h-5">
              {time && (
                <span>
                  <time dateTime={time}>{formatFactoryTime(time)}</time> factory time
                </span>
              )}
              {simulated && <span>Includes simulated power</span>}
            </p>
          </Stat>
        </div>
        <Stat label={<h2>Used today</h2>} value={formatKwh(today.kwh)}>
          {today.kwh === null && !expected ? (
            <p>The day has just begun</p>
          ) : (
            <>
              {expected !== null && <p>{`${formatKwh(expected)} was expected by now`}</p>}
              <p>{`${formatPercent(today.completeness)} of today's data received`}</p>
            </>
          )}
          {today.scenario && <p>Includes simulated energy</p>}
          {tariff !== null && today.kwh !== null && (
            <p>{`About ${formatCost(today.kwh, tariff)} at ${formatRupiah(tariff)} per kWh`}</p>
          )}
        </Stat>
        <Stat label={<h2>Expected tomorrow</h2>} value={formatKwh(tomorrow?.kwh ?? null)}>
          <p>
            {!tomorrow
              ? 'Not enough data yet'
              : tomorrow.low !== null && tomorrow.high !== null
                ? `Likely between ${formatNumber(tomorrow.low)} and ${formatNumber(tomorrow.high)} kWh`
                : 'Estimate'}
          </p>
        </Stat>
      </div>

      {timeline && (
        <div className="mt-6 mb-1 flex flex-wrap items-center gap-x-5 gap-y-3">
          <h2 className="text-lg font-semibold">Last 24 hours</h2>
          <button
            type="button"
            onClick={() => {
              if (playing) return setPlaying(null)
              const from = at === null ? slotTime(timeline, 0) : lookedAt!
              setLookedAt(from)
              setPlaying({ from, since: performance.now() })
            }}
            className="flex cursor-pointer items-center gap-2 rounded-md bg-ink px-3.5 py-1.5 text-sm font-medium text-paper hover:bg-ink-soft"
          >
            <svg viewBox="0 0 12 12" className="size-3" fill="currentColor" aria-hidden="true">
              <path d={playing ? 'M1 1h3.5v10H1zM7.5 1H11v10H7.5z' : 'M2 .5 11.5 6 2 11.5z'} />
            </svg>
            {playing ? 'Pause' : 'Play'}
          </button>
          <p className="text-sm text-ink-soft">Or move along the chart to look back.</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm lg:ml-auto">
            {/* Beside the chart, the wires already lead to the names. */}
            {!wide &&
              groupPower(timeline).map((g) => (
                <li key={g.key} className="flex items-center gap-2">
                  <span className="size-3" style={{ background: g.color }} aria-hidden="true" />
                  {g.name}
                </li>
              ))}
            {/* The line starts at midnight. */}
            {timeline.expected_kw && !!expected && (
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
        </div>
      )}

      <div
        ref={ref}
        className={
          joined
            ? 'grid grid-cols-[1fr_clamp(4.5rem,11vw,9rem)_27rem]'
            : 'grid grid-cols-[2.5rem_1fr] gap-y-8 sm:grid-cols-[8rem_1fr]'
        }
      >
        {timeline && (
          <div className={joined ? '' : 'col-span-2'}>
            <DayChart
              day={timeline}
              at={at}
              top={joined ? HEAD : 22}
              plot={joined ? rows : 210}
              wired={joined}
              focus={focus}
              moving={{ now, cursor, max, powers: shown }}
              onLook={look}
            />
          </div>
        )}
        <div
          className={joined ? '' : 'border-l-3 border-ink'}
          style={{ height: joined ? undefined : rows, paddingTop: joined ? HEAD : 0 }}
        >
          <Wires loads={loads} wires={wires} height={rows} focus={focus} />
        </div>
        <div>
          <h2 className="sr-only">Machines</h2>
          {joined && (
            <div
              className="grid grid-cols-[1fr_5.5rem_5.5rem] items-end gap-x-3 px-3 pb-3 text-sm text-ink-soft"
              style={{ height: HEAD }}
              aria-hidden="true"
            >
              <span>Machine</span>
              <span className="text-right">Today</span>
              <span className="text-right">{past ? 'Power then' : 'Power now'}</span>
            </div>
          )}
          <ul onPointerLeave={() => setFocus(null)}>
            {summary.machines.map((machine, i) => {
              const { kw, color, status } = loads[i]!
              const used = energyOf(machine.slug)
              return (
                <li key={machine.slug} className="relative" style={{ height: row }}>
                  {/* The tip of the wire. It becomes the colour beside the title of the next page. */}
                  <span
                    className="absolute top-1/2 right-full w-1 -translate-y-1/2"
                    style={{
                      height: wires[i]!.end,
                      background:
                        status === 'high_usage' || status === 'off_hours'
                          ? 'var(--color-alert)'
                          : color,
                      viewTransitionName: `color-${machine.slug}`,
                    }}
                    aria-hidden="true"
                  />
                  <Link
                    to={`/machines/${machine.slug}`}
                    onPointerEnter={(event) =>
                      event.pointerType === 'mouse' && setFocus(machine.slug)
                    }
                    onFocus={() => setFocus(machine.slug)}
                    onBlur={() => setFocus(null)}
                    className="group grid h-full grid-cols-[1fr_auto] items-center gap-x-3 rounded-md pl-3 hover:bg-shade sm:grid-cols-[1fr_5.5rem_5.5rem] sm:px-3"
                  >
                    <span className="min-w-0 leading-snug">
                      <span
                        className="block w-fit font-semibold group-hover:underline"
                        style={{ viewTransitionName: `name-${machine.slug}` }}
                      >
                        {machine.name}
                      </span>
                      <span className="flex flex-wrap items-center gap-x-2">
                        {past ? (
                          <Small>{share(kw, total)}</Small>
                        ) : (
                          <>
                            <StatusBadge status={machine.status} short />
                            {machine.scenario && <SimulatedLabel short />}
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
    <p className="mb-5 border-y border-line py-2">
      <span className="font-semibold">All machines are off.</span>
      {time !== null && ` They last ran on ${formatFactoryTime(new Date(time).toISOString())}.`}
      {day && time === null && ' They have not run in the last 24 hours.'} Time passes faster in
      this demo until one starts.{' '}
      {time !== null && (
        <button
          type="button"
          onClick={() => onLook(time + SLOT_MS / 2)}
          className="cursor-pointer font-semibold underline underline-offset-4"
        >
          See that moment
        </button>
      )}
    </p>
  )
}

function Small({ children }: { children: ReactNode }) {
  return <span className="text-sm text-ink-soft">{children}</span>
}

function share(kw: number | null, total: number | null): string {
  if (kw === null) return 'No reading'
  if (!hasPower(kw)) return 'Off'
  return total === null ? '' : `${formatPercent(kw / total)} of the factory`
}
