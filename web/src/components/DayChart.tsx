import { Fragment, type PointerEvent } from 'react'
import type { FactoryDay } from '../lib/api'
import {
  HOUR_MS,
  SLOT_MS,
  gridLines,
  groupPower,
  periodsOf,
  slotCount,
  slotTime,
  totalAt,
} from '../lib/day'
import { formatFactoryHour, formatFactoryTime, formatKw } from '../lib/format'
import { useWidth } from '../lib/useWidth'

const HEIGHT = 250
const TOP = 22
const BOTTOM = 26
const LEFT = 36
const READOUT = 246

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const iso = (time: number) => new Date(time).toISOString()

/** Stacked power of the last 24 hours. Moving along it lets the visitor look back. */
export function DayChart(props: {
  day: FactoryDay
  at: number | null
  onLook: (slot: number | null) => void
}) {
  const { day, at, onLook } = props
  const [ref, width] = useWidth<HTMLDivElement>()
  const groups = groupPower(day)
  const slots = slotCount(day)
  const start = slotTime(day, 0)
  const now = slotTime(day, slots)
  const midnight = Date.parse(day.midnight!)
  const end = Math.max(now, Date.parse(day.end!))
  const expected = day.expected_kw

  const tops = groups.map(() => Array<number>(slots).fill(0))
  let largest = Math.max(0, ...(expected ?? []))
  for (let i = 0; i < slots; i++) {
    let level = 0
    groups.forEach((g, n) => (tops[n]![i] = level += g.kw[i] ?? 0))
    largest = Math.max(largest, level)
  }
  const max = Math.max(10, largest) * 1.02
  const x = (time: number) => LEFT + ((time - start) / (end - start)) * (width - LEFT)
  const y = (kw: number) => HEIGHT - BOTTOM - (kw / max) * (HEIGHT - TOP - BOTTOM)
  const known = groups.reduce(
    (all, g) => all.map((k, i) => k || g.kw[i] !== null),
    Array<boolean>(slots).fill(false),
  )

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

  const expectedLine = expected
    ?.map((kw, h) => {
      const [x0, x1] = [x(midnight + h * HOUR_MS), x(midnight + (h + 1) * HOUR_MS)]
      return `${h ? 'L' : 'M'}${x0.toFixed(1)} ${y(kw).toFixed(1)}H${x1.toFixed(1)}`
    })
    .join('')

  const step = (width < 560 ? 12 : 6) * HOUR_MS
  const ticks: number[] = []
  for (let t = midnight - 24 * HOUR_MS; t < end; t += step) if (t >= start) ticks.push(t)

  const cursor = at === null ? null : slotTime(day, at)
  const shown = at ?? slots - 1

  const cursorX = cursor === null ? 0 : x(cursor + SLOT_MS / 2)
  // Beside the cursor. On a phone above the chart, where the finger doesn't cover it.
  const place =
    width < 560
      ? { bottom: HEIGHT - TOP + 12, left: clamp(cursorX - READOUT / 2, 0, width - READOUT) }
      : cursorX > width / 2
        ? { top: TOP, right: width - cursorX + 10 }
        : { top: TOP, left: cursorX + 10 }

  function follow(event: PointerEvent<HTMLInputElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const slot = Math.floor(((event.clientX - box.left) / box.width) * slots)
    onLook(slot >= slots - 1 ? null : Math.max(0, slot))
  }

  return (
    <div ref={ref} className="plot relative">
      <svg width={width} height={HEIGHT} className="block w-full" aria-hidden="true">
        {gridLines(max).map((kw) => (
          <g key={kw}>
            <path d={`M${LEFT} ${y(kw)}H${width}`} stroke="var(--color-line)" />
            <text
              x={LEFT - 8}
              y={y(kw) + 4}
              textAnchor="end"
              fontSize="14"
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
            y={TOP - 12}
            width={x(slotTime(day, b)) - x(slotTime(day, a))}
            height="5"
            fill="var(--color-line-dark)"
          />
        ))}
        {groups.map((g, n) => (
          <path key={g.key} d={area(tops[n]!, tops[n - 1])} fill={g.color} />
        ))}
        {ticks.map((t) => {
          const hour = formatFactoryHour(iso(t))
          const newDay = hour === '00:00'
          return (
            <g key={t}>
              <path
                d={`M${x(t)} ${newDay ? TOP - 6 : HEIGHT - BOTTOM}V${HEIGHT - BOTTOM + 5}`}
                stroke="var(--color-line-dark)"
              />
              <text
                x={x(t)}
                y={HEIGHT - 6}
                textAnchor={x(t) > width - 30 ? 'end' : x(t) < LEFT + 10 ? 'start' : 'middle'}
                fontSize="14"
                fill={newDay ? 'var(--color-ink)' : 'var(--color-ink-soft)'}
              >
                {newDay ? formatFactoryTime(iso(t)).split(',')[0] : hour}
              </text>
            </g>
          )
        })}
        {expectedLine && (
          // The white edge keeps the line visible on top of the colours.
          <path d={expectedLine} fill="none" stroke="var(--color-paper)" strokeWidth="4" />
        )}
        {expectedLine && (
          <path
            d={expectedLine}
            fill="none"
            stroke="var(--color-ink)"
            strokeWidth="2"
            strokeDasharray="4 3"
          />
        )}
        <path
          d={`M${x(cursor === null ? now : cursor + SLOT_MS / 2)} ${TOP - 6}V${HEIGHT - BOTTOM}`}
          stroke="var(--color-ink)"
          strokeWidth="2"
        />
      </svg>
      {at !== null && (
        <div
          data-testid="readout"
          aria-hidden="true"
          className="pointer-events-none absolute z-10 border border-ink bg-paper px-3 py-2 text-sm whitespace-nowrap"
          style={{ width: READOUT, ...place }}
        >
          <p className="mb-1">{formatFactoryTime(iso(slotTime(day, at)))}</p>
          <dl className="grid grid-cols-[auto_auto] gap-x-5">
            <dt className="font-semibold">Total</dt>
            <dd className="text-right font-semibold">{formatKw(totalAt(day, at))}</dd>
            {groups.map((g) => (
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
        style={{ left: x(start), width: x(now) - x(start), top: 0, height: HEIGHT - BOTTOM }}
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
