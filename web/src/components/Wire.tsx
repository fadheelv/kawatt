import type { MachineNow } from '../lib/api'

const MIN = 2
const MAX = 18

/** A branch of the supply line. Thickness shows power, a gap shows a machine that is off. */
export function Wire({ machine, largestKw }: { machine: MachineNow; largestKw: number }) {
  const { kw, status } = machine
  const width = kw === null ? MIN : Math.max(MIN, (kw / largestKw) * MAX)
  const color =
    status === 'high_usage'
      ? 'var(--color-high)'
      : status === 'off_hours'
        ? 'var(--color-closed)'
        : 'var(--color-wire)'
  return (
    <svg
      viewBox="0 0 96 24"
      preserveAspectRatio="none"
      className="h-6 w-full"
      aria-hidden="true"
      fill="none"
    >
      {status === 'offline' || kw === null ? (
        <path d="M0 12H96" stroke="var(--color-silent)" strokeWidth={MIN} strokeDasharray="5 5" />
      ) : status === 'off' ? (
        <path d="M0 12H36L58 3M62 12H96" stroke="var(--color-wire)" strokeWidth={MIN} />
      ) : (
        <path d="M0 12H96" stroke={color} strokeWidth={width} />
      )}
    </svg>
  )
}
