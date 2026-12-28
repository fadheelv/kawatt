import { Fragment, useMemo, type PointerEvent } from 'react'
import type { FactoryDay } from '../lib/api'
import {
  HOUR_MS,
  SLOT_MS,
  gridLines,
  groupOf,
  groupPower,
  periodsOf,
  slotCount,
  slotTime,
  totalAt,
  type PowerGroup,
} from '../lib/day'
import { formatFactoryHour, formatFactoryTime, formatKw } from '../lib/format'
import { useWidth } from '../lib/useWidth'

export const BOTTOM = 28
const LEFT = 34
const READOUT = 246
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const iso = (time: number) => new Date(time).toISOString()

export interface Moving {
  /** Times in slots since 1970. */
  now: number
  cursor: number
  max: number
  /** In the order of the machines. */
  powers: number[]
}

/**
 * Stacked power of the last 24 hours. Moving along it lets the visitor look back. When wires
 * continue it on the right, the chosen moment flows on to them, and later power is an outline.
 *
 * `at` is the chosen slot, for the text. `moving` is what is drawn, on its way there.
 */
export function DayChart(props: {
  day: FactoryDay
  at: number | null
  top: number
  plot: number
  wired: boolean
  focus: string | null
  moving: Moving
  onLook: (time: number | null) => void
}) {
  const { day, at, top, plot, wired, focus, onLook } = props
  const { max, powers } = props.moving
  const [ref, width] = useWidth<HTMLDivElement>()
  const height = top + plot + BOTTOM
  const base = top + plot
  const slots = slotCount(day)
  const start = slotTime(day, 0)
  const now = slotTime(day, slots)
  const midnight = Date.parse(day.midnight!)
  const x = (time: number) => LEFT + ((time - start) / (now - start)) * (width - LEFT)
  const y = (kw: number) => base - (kw / max) * plot

  // The last machine lies at the bottom, in the same order as the list beside the chart.
  const groups = useMemo(() => groupPower(day).reverse(), [day])
  const drawn = useMemo(
    () => draw(day, groups, { width, base, plot, max }),
    [day, groups, width, base, plot, max],
  )
  const dim = (key: string) => (focus && groupOf(focus) !== key ? 0.2 : 1)

  const step = (width < 560 ? 12 : 6) * HOUR_MS
  const ticks: number[] = []
  for (let t = midnight - 24 * HOUR_MS; t < now; t += step) if (t >= start) ticks.push(t)

  const shown = at ?? slots - 1
  // New data slides in from the right.
  const behind = (now / SLOT_MS - props.moving.now) * ((width - LEFT) / slots)
  const slide = `translate(${behind.toFixed(2)})`
  const left = (props.moving.now - props.moving.cursor) * ((width - LEFT) / slots)
  const cursorX = clamp(width - left, LEFT, width)
  const flowing = wired && left > 0.1
  const flow = groups.map((g) =>
    day.machines.reduce((kw, m, i) => kw + (groupOf(m.slug) === g.key ? (powers[i] ?? 0) : 0), 0),
  )

  function follow(event: PointerEvent<HTMLInputElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const time = start + clamp((event.clientX - box.left) / box.width, 0, 1) * (now - start)
    onLook(time >= now - SLOT_MS ? null : time)
  }

  return (
    <div ref={ref} className="plot relative">
      <svg width={width} height={height} className="block w-full" aria-hidden="true">
        <clipPath id="until-cursor">
          <rect x={LEFT} width={(flowing ? cursorX : width) - LEFT} height={height} />
        </clipPath>
        <clipPath id="after-cursor">
          <rect x={cursorX} width={width - cursorX} height={height} />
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
        <g transform={slide}>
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
        </g>
        <g clipPath="url(#until-cursor)">
          <g transform={slide}>
            {groups.map((g, n) => (
              <path
                key={g.key}
                d={drawn.areas[n]}
                fill={g.color}
                opacity={dim(g.key)}
                className="layer"
              />
            ))}
            {/* The white edge keeps the line visible on top of the colours. */}
            <path d={drawn.expected} fill="none" stroke="var(--color-paper)" strokeWidth="4" />
            <path
              d={drawn.expected}
              fill="none"
              stroke="var(--color-ink)"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
          </g>
        </g>
        {flowing && (
          <g clipPath="url(#after-cursor)">
            {groups.map((g, n) => {
              const below = flow.slice(0, n).reduce((a, b) => a + b, 0)
              return (
                <rect
                  key={g.key}
                  x={cursorX}
                  y={y(below + flow[n]!)}
                  width={width - cursorX}
                  height={(flow[n]! / max) * plot}
                  fill={g.color}
                  opacity={dim(g.key)}
                  className="layer"
                />
              )
            })}
            <g transform={slide} fill="none">
              <path d={drawn.outline} stroke="var(--color-paper)" strokeWidth="4" />
              <path d={drawn.outline} stroke="var(--color-ink)" strokeWidth="1.5" />
            </g>
          </g>
        )}
        <g transform={slide}>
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
        </g>
        {(flowing || !wired) && (
          <path d={`M${cursorX} ${top - 8}V${base}`} stroke="var(--color-ink)" strokeWidth="2" />
        )}
        {wired && (
          <path
            d={`M${width - 1.5} ${top - 8}V${base}`}
            stroke="var(--color-ink)"
            strokeWidth="3"
          />
        )}
        {wired && at !== null && (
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
          onLook(slot === slots - 1 ? null : slotTime(day, slot) + SLOT_MS / 2)
        }}
        onPointerMove={follow}
        onPointerDown={follow}
        onPointerLeave={(event) => event.pointerType === 'mouse' && onLook(null)}
        onKeyDown={(event) => event.key === 'Escape' && onLook(null)}
      />
    </div>
  )
}

/** The shapes that only change with the data and the size, not while the cursor moves. */
function draw(
  day: FactoryDay,
  groups: PowerGroup[],
  size: { width: number; base: number; plot: number; max: number },
) {
  const slots = slotCount(day)
  const x = (slot: number) => (LEFT + (slot / slots) * (size.width - LEFT)).toFixed(1)
  const y = (kw: number) => (size.base - (kw / size.max) * size.plot).toFixed(1)
  const tops = groups.map(() => Array<number>(slots).fill(0))
  const known = Array<boolean>(slots).fill(false)
  for (let i = 0; i < slots; i++) {
    let level = 0
    groups.forEach((g, n) => {
      tops[n]![i] = level += g.kw[i] ?? 0
      if (g.kw[i] !== null) known[i] = true
    })
  }
  const periods = periodsOf(known)

  /** Steps, because each value is an average over 15 minutes. */
  const line = ([a, b]: [number, number], kw: number[]) => {
    let path = ''
    for (let i = a; i < b; i++) path += `${path ? 'L' : 'M'}${x(i)} ${y(kw[i]!)}H${x(i + 1)}`
    return path
  }
  const areas = groups.map((_, n) =>
    periods
      .map(([a, b]) => {
        let back = ''
        for (let i = a; i < b; i++) back = `L${x(i + 1)} ${y(tops[n - 1]?.[i] ?? 0)}H${x(i)}${back}`
        return `${line([a, b], tops[n]!)}${back}Z`
      })
      .join(''),
  )
  const outline = periods.map((period) => line(period, tops.at(-1)!)).join('')

  const midnight = (Date.parse(day.midnight!) - slotTime(day, 0)) / SLOT_MS
  const expected = (day.expected_kw ?? [])
    .map((kw, hour) => [midnight + hour * 4, kw] as const)
    .filter(([slot]) => slot < slots && slot + 4 > 0)
    .map(([slot, kw], i) => {
      const end = Math.min(slot + 4, slots)
      return `${i ? 'L' : 'M'}${x(Math.max(slot, 0))} ${y(kw)}H${x(end)}`
    })
    .join('')
  return { areas, outline, expected }
}
