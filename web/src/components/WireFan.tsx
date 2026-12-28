import type { Status } from '../lib/api'
import { branches } from '../lib/day'

const WIDTH = 100
const COLORS: Partial<Record<Status, string>> = {
  high_usage: 'var(--color-high)',
  off_hours: 'var(--color-closed)',
}

export interface Load {
  slug: string
  kw: number | null
  color: string
  /** Only known for now, not while looking back. */
  status?: Status
}

/** Thickness shows power. Machines without power have an open switch, silent sensors a dashed wire. */
export function WireFan(props: { loads: Load[]; scaleKw: number; row: number; live: boolean }) {
  const { loads, scaleKw, row, live } = props
  const bundle = row * 1.9
  const wires = branches(
    loads.map((l) => l.kw),
    { scaleKw, bundle, row },
  )
  const height = loads.length * row
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${height}`}
      preserveAspectRatio="none"
      width="100%"
      height={height}
      fill="none"
      aria-hidden="true"
    >
      {loads.map(({ slug, kw, color, status }, i) => {
        const { from, to, thickness } = wires[i]!
        const middle = `M0 ${from}C${WIDTH * 0.55} ${from} ${WIDTH * 0.45} ${to} ${WIDTH} ${to}`
        if (thickness === 0) {
          return (
            <path
              key={slug}
              d={middle}
              stroke="var(--color-cabinet-dark)"
              strokeWidth={1.5}
              strokeDasharray={kw === null ? '4 5' : undefined}
              vectorEffect="non-scaling-stroke"
            />
          )
        }
        const half = thickness / 2
        const edge = (y0: number, y1: number, back = false) =>
          back
            ? `L${WIDTH} ${y1}C${WIDTH * 0.45} ${y1} ${WIDTH * 0.55} ${y0} 0 ${y0}Z`
            : `M0 ${y0}C${WIDTH * 0.55} ${y0} ${WIDTH * 0.45} ${y1} ${WIDTH} ${y1}`
        return (
          <g key={slug}>
            <path
              className="branch"
              d={edge(from - half, to - half) + edge(from + half, to + half, true)}
              fill={(status && COLORS[status]) ?? color}
            />
            {live && (
              <path
                className="current hidden sm:block"
                d={middle}
                stroke="var(--color-ink)"
                strokeOpacity={0.6}
                strokeWidth={Math.min(3, Math.max(1.5, thickness / 6))}
                strokeLinecap="round"
                strokeDasharray="4 40"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}
