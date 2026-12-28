import { Fragment, type PointerEvent } from 'react'
import type { FactoryDay } from '../lib/api'
import {
  HOUR_MS,
  SLOT_MS,
  gridLines,
  groupOf,
  groupPower,
  peakKw,
  periodsOf,
  slotCount,
  slotTime,
  totalAt,
} from '../lib/day'
import { formatFactoryHour, formatFactoryTime, formatKw } from '../lib/format'
import { useWidth } from '../lib/useWidth'

export const BOTTOM = 28
const LEFT = 34
const READOUT = 246
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const iso = (time: number) => new Date(time).toISOString()

/**
 * Stacked power of the last 24 hours. Moving along it lets the visitor look back. When wires
 * continue it on the right, the chosen moment flows on to them, and later power is an outline.
 */
export function DayChart(props: {
  day: FactoryDay
  at: number | null
  top: number
  plot: number
  wired: boolean
  focus: string | null
  onLook: (slot: number | null) => void
}) {
  const { day, at, top, plot, wired, focus, onLook } = props
  const [ref, width] = useWidth<HTMLDivElement>()
  const height = top + plot + BOTTOM
  const base = top + plot
  // The last machine lies at the bottom, in the same order as the list beside the chart.
  const groups = groupPower(day).reverse()
  const slots = slotCount(day)
  const start = slotTime(day, 0)
  const now = slotTime(day, slots)
  const midnight = Date.parse(day.midnight!)
  const max = peakKw(day)
  const x = (time: number) => LEFT + ((time - start) / (now - start)) * (width - LEFT)
  const y = (kw: number) => base - (kw / max) * plot
  const tops = groups.map(() => Array<number>(slots).fill(0))
  for (let i = 0; i < slots; i++) {
    let level = 0
    groups.forEach((g, n) => (tops[n]![i] = level += g.kw[i] ?? 0))
  }
  const known = groups.reduce(
    (all, g) => all.map((k, i) => k || g.kw[i] !== null),
    Array<boolean>(slots).fill(false),
  )
  const dim = (key: string) => (focus && groupOf(focus) !== key ? 0.2 : 1)

  /** Slots are drawn as steps, because each value is an average over 15 minutes. */
  function area(upper: number[], lower: number[] | undefined): string {
    return periodsOf(known)
      .map(([a, b]) => {
        let forth = ''
        let back = ''
        for (let i = a; i < b; i++) {
          const [x0, x1] = [x(slotTime(day, i)).toFixed(1), x(slotTime(day, i + 1)).toFixed(1)]
          const [u, l] = [y(upper[i]!).toFixed(1), y(lower?.[i] ?? 0).toFixed(1)]
          forth += `${forth ? 'L' : 'M'}${x0} ${u}H${x1}`
          back = `L${x1} ${l}H${x0}${back}`
        }
        return `${forth}${back}Z`
      })
      .join('')
  }

  const expectedLine = day.expected_kw
    ?.map((kw, hour) => [midnight + hour * HOUR_MS, kw] as const)
    .filter(([time]) => time < now)
    .map(([time, kw], i) => {
      const [x0, x1] = [x(Math.max(time, start)), x(Math.min(time + HOUR_MS, now))]
      return `${i ? 'L' : 'M'}${x0.toFixed(1)} ${y(kw).toFixed(1)}H${x1.toFixed(1)}`
    })
    .join('')

  const step = (width < 560 ? 12 : 6) * HOUR_MS
  const ticks: number[] = []
  for (let t = midnight - 24 * HOUR_MS; t < now; t += step) if (t >= start) ticks.push(t)

  const cursor = at === null ? null : slotTime(day, at)
  const shown = at ?? slots - 1

  const cursorX = cursor === null ? x(now) : x(cursor + (wired ? SLOT_MS : SLOT_MS / 2))
  const flowing = wired && at !== null
  const later = flowing
    ? periodsOf(known.map((k, i) => k && i > at))
        .map(([a, b]) => {
          let line = ''
          for (let i = a; i < b; i++)
            line += `${line ? 'L' : 'M'}${x(slotTime(day, i)).toFixed(1)} ${y(tops.at(-1)![i]!).toFixed(1)}H${x(slotTime(day, i + 1)).toFixed(1)}`
          return line
        })
        .join('')
    : ''

  function follow(event: PointerEvent<HTMLInputElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const slot = Math.floor(((event.clientX - box.left) / box.width) * slots)
    onLook(slot >= slots - 1 ? null : Math.max(0, slot))
  }

  return (
    <div ref={ref} className="plot relative">
      <svg width={width} height={height} className="block w-full" aria-hidden="true">
        <clipPath id="until-cursor">
          <rect x="0" y="0" width={flowing ? cursorX : width} height={height} />
        </clipPath>
        {gridLines(max).map((kw) => (
          <g key={kw}>
            <path d={`M${LEFT} ${y(kw)}H${width}`} stroke="var(--color-line)" />
            <text
              x={LEFT - 8}
              y={y(kw) + 4}
              textAnchor="end"
              fontSize="13"
              fill="var(--color-ink-soft)"
            >
              {kw}
            </text>
          </g>
        ))}
        {periodsOf(day.simulated).map(([a, b]) => (
          <rect
            key={slotTime(day, a)}
            x={x(slotTime(day, a))}
            y={top - 8}
            width={x(slotTime(day, b)) - x(slotTime(day, a))}
            height="5"
            fill="var(--color-line-dark)"
          />
        ))}
        {groups.map((g, n) => (
          <path
            key={g.key}
            d={area(tops[n]!, tops[n - 1])}
            fill={g.color}
            opacity={dim(g.key)}
            clipPath="url(#until-cursor)"
            className="layer"
          />
        ))}
        {flowing &&
          groups.map((g, n) => {
            const [upper, lower] = [y(tops[n]![at]!), y(tops[n - 1]?.[at] ?? 0)]
            return (
              <rect
                key={g.key}
                x={cursorX}
                y={upper}
                width={width - cursorX}
                height={lower - upper}
                fill={g.color}
                opacity={dim(g.key)}
              />
            )
          })}
        {later && <path d={later} fill="none" stroke="var(--color-paper)" strokeWidth="4" />}
        {later && <path d={later} fill="none" stroke="var(--color-ink)" strokeWidth="1.5" />}
        {ticks.map((t) => {
          const hour = formatFactoryHour(iso(t))
          const newDay = hour === '00:00'
          return (
            <g key={t}>
              <path d={`M${x(t)} ${base}V${base + 5}`} stroke="var(--color-line-dark)" />
              <text
                x={x(t)}
                y={height - 6}
                textAnchor={x(t) > width - 30 ? 'end' : x(t) < LEFT + 10 ? 'start' : 'middle'}
                fontSize="13"
                fill={newDay ? 'var(--color-ink)' : 'var(--color-ink-soft)'}
              >
                {newDay ? formatFactoryTime(iso(t)).split(',')[0] : hour}
              </text>
            </g>
          )
        })}
        {expectedLine && (
          // The white edge keeps the line visible on top of the colours.
          <path
            d={expectedLine}
            clipPath="url(#until-cursor)"
            fill="none"
            stroke="var(--color-paper)"
            strokeWidth="4"
          />
        )}
        {expectedLine && (
          <path
            d={expectedLine}
            clipPath="url(#until-cursor)"
            fill="none"
            stroke="var(--color-ink)"
            strokeWidth="2"
            strokeDasharray="4 3"
          />
        )}
        {(at !== null || !wired) && (
          <path d={`M${cursorX} ${top - 8}V${base}`} stroke="var(--color-ink)" strokeWidth="2" />
        )}
        {wired && (
          <path
            d={`M${width - 1.5} ${top - 8}V${base}`}
            stroke="var(--color-ink)"
            strokeWidth="3"
          />
        )}
        {flowing && (
          <text
            data-testid="moment"
            x={clamp(cursorX, LEFT + 80, width - 85)}
            y={top - 18}
            textAnchor="middle"
            fontSize="14"
            fontWeight="600"
            fill="var(--color-ink)"
          >
            {formatFactoryTime(iso(slotTime(day, at)))}
            <tspan dx="10">{formatKw(totalAt(day, at))}</tspan>
          </text>
        )}
      </svg>
      {at !== null && !wired && (
        <div
          data-testid="readout"
          aria-hidden="true"
          className="pointer-events-none absolute z-10 border border-ink bg-paper rounded-md px-3 py-2 text-sm whitespace-nowrap"
          style={{
            width: READOUT,
            bottom: plot + BOTTOM + 12,
            left: clamp(cursorX - READOUT / 2, 0, Math.max(0, width - READOUT)),
          }}
        >
          <p className="mb-1">{formatFactoryTime(iso(slotTime(day, at)))}</p>
          <dl className="grid grid-cols-[auto_auto] gap-x-5">
            <dt className="font-semibold">Total</dt>
            <dd className="text-right font-semibold">{formatKw(totalAt(day, at))}</dd>
            {groups.toReversed().map((g) => (
              <Fragment key={g.key}>
                <dt className="flex items-center gap-2">
                  <span className="size-2.5" style={{ background: g.color }} />
                  {g.name}
                </dt>
                <dd className="text-right">{formatKw(g.kw[at] ?? null)}</dd>
              </Fragment>
            ))}
          </dl>
        </div>
      )}
      <input
        type="range"
        className="timeline absolute m-0"
        style={{ left: x(start), width: x(now) - x(start), top: 0, height: base }}
        aria-label="Look back over the last 24 hours"
        aria-valuetext={`${formatFactoryTime(iso(slotTime(day, shown)))}: ${formatKw(totalAt(day, shown))}`}
        min={0}
        max={slots - 1}
        value={shown}
        onChange={(event) => {
          const slot = Number(event.target.value)
          onLook(slot === slots - 1 ? null : slot)
        }}
        onPointerMove={follow}
        onPointerDown={follow}
        onPointerLeave={(event) => event.pointerType === 'mouse' && onLook(null)}
        onKeyDown={(event) => event.key === 'Escape' && onLook(null)}
      />
    </div>
  )
}
