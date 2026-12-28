import type { Status } from '../lib/api'
import type { Wire } from '../lib/day'

const WIDTH = 100
const COLORS: Partial<Record<Status, string>> = {
  high_usage: 'var(--color-alert)',
  off_hours: 'var(--color-alert)',
}

export interface Load {
  slug: string
  kw: number | null
  color: string
  /** Only known for now, not while looking back. */
  status?: Status
}

/** Thickness shows power. Machines without power have a thin grey wire, silent sensors a dashed one. */
export function Wires(props: {
  loads: Load[]
  wires: Wire[]
  height: number
  focus: string | null
}) {
  const { loads, wires, height, focus } = props
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${height}`}
      preserveAspectRatio="none"
      width="100%"
      height={height}
      fill="none"
      className="block overflow-visible"
      aria-hidden="true"
    >
      {loads.map(({ slug, kw, color, status }, i) => {
        const { from, to, thickness, end } = wires[i]!
        const curve = (y0: number, y1: number) =>
          `M0 ${y0}C${WIDTH * 0.5} ${y0} ${WIDTH * 0.5} ${y1} ${WIDTH} ${y1}`
        if (thickness === 0) {
          return (
            <path
              key={slug}
              d={curve(from, to)}
              stroke="var(--color-line-dark)"
              strokeWidth={1.5}
              strokeDasharray={kw === null ? '4 5' : undefined}
              vectorEffect="non-scaling-stroke"
            />
          )
        }
        const [y0, y1] = [from + thickness / 2, to + end / 2]
        return (
          <path
            key={slug}
            className="branch"
            opacity={focus && focus !== slug ? 0.2 : 1}
            d={`${curve(from - thickness / 2, to - end / 2)}L${WIDTH} ${y1}C${WIDTH * 0.5} ${y1} ${WIDTH * 0.5} ${y0} 0 ${y0}Z`}
            fill={(status && COLORS[status]) ?? color}
          />
        )
      })}
    </svg>
  )
}
