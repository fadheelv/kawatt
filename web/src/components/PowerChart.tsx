import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Point } from '../lib/api'
import { gridLines } from '../lib/day'
import { formatFactoryHour, formatFactoryTime, formatKw } from '../lib/format'

const SLOT_MS = 15 * 60 * 1000
const COLORS = {
  usual: 'var(--color-ink)',
  limit: 'var(--color-alert)',
}

interface Row extends Omit<Point, 'ts'> {
  t: number
}

function simulatedPeriods(rows: Row[]): [number, number][] {
  const periods: [number, number][] = []
  for (const row of rows) {
    if (!row.scenario) continue
    const last = periods.at(-1)
    if (last && last[1] === row.t) last[1] = row.t + SLOT_MS
    else periods.push([row.t, row.t + SLOT_MS])
  }
  return periods
}

/** Ticks at round factory times, found in the data so that clock changes stay correct. */
type TickUnit = 'hours' | 'days'

function ticksFor(rows: Row[], unit: TickUnit): number[] {
  const wanted = unit === 'hours' ? ['00:00', '06:00', '12:00', '18:00'] : ['00:00']
  const ticks = rows
    .map((row) => row.t)
    .filter((t) => wanted.includes(formatFactoryHour(new Date(t).toISOString())))
  const step = Math.ceil(ticks.length / 8)
  return ticks.filter((_, i) => i % step === 0)
}

function tickLabel(t: number): string {
  const iso = new Date(t).toISOString()
  const hour = formatFactoryHour(iso)
  if (hour !== '00:00') return hour
  return formatFactoryTime(iso).split(',')[0]!.replace(/^\w+ /, '')
}

export function PowerChart({
  points,
  ticks,
  color,
}: {
  points: Point[]
  ticks: TickUnit
  color: string
}) {
  if (points.every((p) => p.kw === null)) {
    return <p className="py-16 text-center text-ink-soft">No readings in this period</p>
  }
  const rows: Row[] = points.map(({ ts, ...rest }) => ({ ...rest, t: Date.parse(ts) }))
  const periods = simulatedPeriods(rows)
  const largest = Math.max(1, ...rows.flatMap((row) => [row.kw ?? 0, row.upper_kw ?? 0]))
  const hasUsual = rows.some((row) => row.usual_kw !== null)
  const hasLimit = rows.some((row) => row.upper_kw !== null)
  return (
    <figure>
      <figcaption className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <Key color={color} width={8} label="Power" />
        {hasUsual && <Key color={COLORS.usual} width={2} label="Usual" />}
        {hasLimit && <Key color={COLORS.limit} width={2} dashed label="Alert limit" />}
        {periods.length > 0 && (
          <span className="inline-flex items-center gap-2">
            <span className="h-3.5 w-5 bg-line-dark/30" aria-hidden="true" />
            <span>Simulated scenario</span>
          </span>
        )}
      </figcaption>
      <div
        className="h-96"
        role="img"
        aria-label="Power over time in kW. The table below lists energy by day."
      >
        <ResponsiveContainer initialDimension={{ width: 800, height: 384 }}>
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid syncWithTicks vertical={false} stroke="var(--color-line)" />
            {periods.map(([from, to]) => (
              <ReferenceArea
                key={from}
                x1={from}
                x2={to}
                fill="var(--color-line-dark)"
                fillOpacity={0.18}
                ifOverflow="hidden"
              />
            ))}
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              ticks={ticksFor(rows, ticks)}
              tickFormatter={tickLabel}
              tick={{ fontSize: 13, fill: 'var(--color-ink-soft)' }}
              stroke="var(--color-line-dark)"
            />
            <YAxis
              width={40}
              domain={[0, largest * 1.02]}
              ticks={gridLines(largest)}
              tick={{ fontSize: 13, fill: 'var(--color-ink-soft)' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: 'var(--color-ink)' }}
              content={({ active, payload }) =>
                active && payload?.[0] ? <Readout row={payload[0].payload as Row} /> : null
              }
            />
            <Area
              dataKey="kw"
              fill={color}
              fillOpacity={1}
              type="stepAfter"
              stroke="none"
              activeDot={false}
              isAnimationActive={false}
            />
            <Line
              className="power-line"
              type="stepAfter"
              dataKey="kw"
              stroke={color}
              strokeWidth={1}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="usual_kw"
              stroke={COLORS.usual}
              strokeWidth={1.5}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="upper_kw"
              stroke={COLORS.limit}
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </figure>
  )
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

function Readout({ row }: { row: Row }) {
  return (
    <div className="rounded-md border border-ink bg-paper px-3 py-2 text-sm">
      <p className="text-ink-soft">{formatFactoryTime(new Date(row.t).toISOString())}</p>
      <p className="font-semibold">{row.kw === null ? 'No reading' : formatKw(row.kw)}</p>
      {row.usual_kw !== null && <p>Usual {formatKw(row.usual_kw)}</p>}
      {row.upper_kw !== null && <p>Alert limit {formatKw(row.upper_kw)}</p>}
      {row.scenario && <p className="text-ink-soft">Simulated</p>}
    </div>
  )
}
