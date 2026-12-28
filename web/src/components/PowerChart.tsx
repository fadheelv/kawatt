import { useMemo } from 'react'
import type { Point } from '../lib/api'
import { SLOT_MS, clamp, gridLines, periodsOf } from '../lib/day'
import { formatFactoryHour, formatFactoryTime, formatKw } from '../lib/format'
import { useEased } from '../lib/useEased'
import { useWidth } from '../lib/useWidth'
import { Timeline } from './Timeline'

const TOP = 34
const PLOT = 300
const BASE = TOP + PLOT
const HEIGHT = BASE + 28
const LEFT = 34
const TICK_WIDTH = 72
const iso = (time: number) => new Date(time).toISOString()

/** Ticks at round factory times, found in the data so that clock changes stay correct. */
type TickUnit = 'hours' | 'days'

function ticksFor(times: number[], unit: TickUnit, room: number): number[] {
  const at = (hours: string[]) => times.filter((t) => hours.includes(formatFactoryHour(iso(t))))
  const choices =
    unit === 'hours' ? [at(['00:00', '06:00', '12:00', '18:00']), at(['00:00', '12:00'])] : []
  const days = at(['00:00'])
  const fitting = choices.find((ticks) => ticks.length <= room)
  const step = Math.ceil(days.length / Math.max(1, room))
  return fitting ?? days.filter((_, i) => i % step === 0)
}

function tickLabel(t: number): string {
  const hour = formatFactoryHour(iso(t))
  if (hour !== '00:00') return hour
  return formatFactoryTime(iso(t)).split(',')[0]!.replace(/^\w+ /, '')
}

/** Power of one machine. It moves like the chart on the overview, and `at` is the chosen slot. */
export function PowerChart(props: {
  points: Point[]
  ticks: TickUnit
  color: string
  lookedAt: number | null
  at: number | null
  onLook: (time: number | null) => void
}) {
  const { points, color, lookedAt, at, onLook } = props
  const [ref, width] = useWidth<HTMLDivElement>()
  const slots = points.length
  const start = Date.parse(points[0]!.ts)
  const end = start + slots * SLOT_MS
  const largest = useMemo(
    () => Math.max(1, ...points.flatMap((p) => [p.kw ?? 0, p.upper_kw ?? 0])) * 1.02,
    [points],
  )
  const shown = points[at ?? slots - 1]!
  const [now = 0, cursor = 0, max = 1, level = 0] = useEased([
    end / SLOT_MS,
    (at === null ? end : lookedAt!) / SLOT_MS,
    largest,
    shown.kw ?? 0,
  ])
  const drawn = useMemo(() => draw(points, width, max), [points, width, max])
  if (points.every((p) => p.kw === null)) {
    return <p className="py-16 text-center text-ink-soft">No readings in this period</p>
  }

  const slotWidth = (width - LEFT) / slots
  const x = (time: number) => LEFT + ((time - start) / SLOT_MS) * slotWidth
  const y = (kw: number) => BASE - (kw / max) * PLOT
  // New data slides in from the right.
  const slide = `translate(${((end / SLOT_MS - now) * slotWidth).toFixed(2)})`
  const cursorX = clamp(width - (now - cursor) * slotWidth, LEFT, width)
  const looking = width - cursorX > 0.1
  const simulated = periodsOf(points.map((p) => p.scenario))
  const ticks = ticksFor(
    points.map((p) => Date.parse(p.ts)),
    props.ticks,
    Math.floor((width - LEFT) / TICK_WIDTH),
  )
  const time = formatFactoryTime(shown.ts)
  const value = shown.kw === null ? 'No reading' : formatKw(shown.kw)
  return (
    <figure>
      <figcaption className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <Key color={color} width={8} label="Power" />
        {drawn.usual && <Key color="var(--color-ink)" width={2} label="Usual" />}
        {drawn.limit && <Key color="var(--color-alert)" width={2} dashed label="Alert limit" />}
        {simulated.length > 0 && (
          <span className="inline-flex items-center gap-2">
            <span className="h-1.5 w-5 bg-line-dark" aria-hidden="true" />
            <span>Simulated scenario</span>
          </span>
        )}
      </figcaption>
      <div ref={ref} className="plot relative">
        <svg width={width} height={HEIGHT} className="block w-full" aria-hidden="true">
          <clipPath id="plot">
            <rect x={LEFT} width={width - LEFT} height={HEIGHT} />
          </clipPath>
          <clipPath id="looked-back">
            <rect x={LEFT} width={cursorX - LEFT} height={HEIGHT} />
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
          <g clipPath="url(#plot)">
            <g transform={slide}>
              {simulated.map(([a, b]) => (
                <rect
                  key={points[a]!.ts}
                  x={LEFT + a * slotWidth}
                  y={TOP - 8}
                  width={(b - a) * slotWidth}
                  height="5"
                  fill="var(--color-line-dark)"
                />
              ))}
              {/* What comes after the chosen moment stays visible, but steps back. */}
              <path d={drawn.area} fill={color} opacity={looking ? 0.25 : 1} />
            </g>
          </g>
          {looking && (
            <g clipPath="url(#looked-back)">
              <path d={drawn.area} fill={color} transform={slide} />
            </g>
          )}
          <g clipPath="url(#plot)" fill="none">
            <g transform={slide}>
              <g className="power-line">
                <path d={drawn.line} stroke={color} />
              </g>
              <path d={drawn.usual} stroke="var(--color-paper)" strokeWidth="3.5" />
              <path d={drawn.usual} stroke="var(--color-ink)" strokeWidth="1.5" />
              <path
                d={drawn.limit}
                stroke="var(--color-alert)"
                strokeWidth="2"
                strokeDasharray="6 4"
              />
            </g>
          </g>
          <g transform={slide}>
            {ticks.map((t) => (
              <g key={t}>
                <path d={`M${x(t)} ${BASE}V${BASE + 5}`} stroke="var(--color-line-dark)" />
                <text
                  x={x(t)}
                  y={HEIGHT - 6}
                  textAnchor={x(t) > width - 30 ? 'end' : x(t) < LEFT + 10 ? 'start' : 'middle'}
                  fontSize="13"
                  fill="var(--color-ink-soft)"
                >
                  {tickLabel(t)}
                </text>
              </g>
            ))}
          </g>
          <path d={`M${LEFT} ${BASE}H${width}`} stroke="var(--color-line-dark)" />
          {looking && (
            <path d={`M${cursorX} ${TOP - 8}V${BASE}`} stroke="var(--color-ink)" strokeWidth="2" />
          )}
          {looking && shown.kw !== null && (
            <circle
              cx={cursorX}
              cy={y(level)}
              r="6"
              fill={color}
              stroke="var(--color-paper)"
              strokeWidth="2.5"
            />
          )}
          {at !== null && (
            <text
              x={clamp(cursorX, LEFT + 85, width - 90)}
              y={TOP - 16}
              textAnchor="middle"
              fontSize="14"
              fontWeight="600"
              fill="var(--color-ink)"
            >
              {time}
              <tspan dx="10">{value}</tspan>
            </text>
          )}
        </svg>
        <Timeline
          label="Look back in time"
          valueText={`${time}: ${value}`}
          start={start}
          slots={slots}
          at={at}
          box={{ left: LEFT, width: width - LEFT, height: BASE }}
          onLook={onLook}
        />
      </div>
    </figure>
  )
}

/** The shapes that only change with the data and the size, not while the cursor moves. */
function draw(points: Point[], width: number, max: number) {
  const x = (slot: number) => (LEFT + (slot / points.length) * (width - LEFT)).toFixed(1)
  const y = (kw: number) => (BASE - (kw / max) * PLOT).toFixed(1)
  /** Steps, because each value is an average over 15 minutes. Missing values leave a gap. */
  const steps = (key: 'kw' | 'usual_kw' | 'upper_kw', close = false) =>
    periodsOf(points.map((p) => p[key] !== null))
      .map(([a, b]) => {
        let path = ''
        for (let i = a; i < b; i++)
          path += `${path ? 'L' : 'M'}${x(i)} ${y(points[i]![key]!)}H${x(i + 1)}`
        return close ? `${path}V${BASE}H${x(a)}Z` : path
      })
      .join('')
  return {
    area: steps('kw', true),
    line: steps('kw'),
    usual: steps('usual_kw'),
    limit: steps('upper_kw'),
  }
}

function Key(props: { color: string; width: number; dashed?: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg viewBox="0 0 20 8" className="h-2 w-5" aria-hidden="true">
        <path
          d="M0 4H20"
          stroke={props.color}
          strokeWidth={props.width}
          strokeDasharray={props.dashed ? '6 3' : undefined}
        />
      </svg>
      <span>{props.label}</span>
    </span>
  )
}
