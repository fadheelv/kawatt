const W = 120
const H = 32

/** The last 24 hours of one machine, on its own scale. */
export function Sparkline(props: { kw: (number | null)[]; color: string; at: number | null }) {
  const { kw, color, at } = props
  const max = Math.max(1, ...kw.map((v) => v ?? 0))
  const x = (i: number) => (i / Math.max(1, kw.length - 1)) * (W - 6) + 3
  const y = (v: number) => H - 3 - (v / max) * (H - 6)
  let d = ''
  kw.forEach((v, i) => {
    if (v !== null)
      d += `${i > 0 && kw[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`
  })
  const slot = at ?? kw.length - 1
  const value = kw[slot] ?? null
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="1.75" strokeLinejoin="round" />
      {value !== null && <circle cx={x(slot)} cy={y(value)} r="3" fill="var(--color-ink)" />}
    </svg>
  )
}
