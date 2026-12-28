/** Power now against what is usual for the machine, drawn as a wire that enters from the left. */
export function PowerGauge(props: {
  kw: number
  usual: number
  limit: number | null
  color: string
}) {
  const { kw, usual, limit, color } = props
  const end = Math.max(kw, usual, limit ?? 0) * 1.15
  const at = (value: number) => `${(value / end) * 100}%`
  return (
    <div className="relative h-20" aria-hidden="true">
      <div className="absolute inset-x-0 top-8 h-6 bg-cabinet/60" />
      <div
        className="absolute top-8 left-0 h-6 transition-[width] duration-500 motion-reduce:transition-none"
        style={{ width: at(kw), background: color }}
      />
      <Mark left={at(usual)} label="Usual" />
      {limit !== null && <Mark left={at(limit)} label="Alert limit" below />}
    </div>
  )
}

function Mark({ left, label, below }: { left: string; label: string; below?: boolean }) {
  return (
    <div
      className={`absolute top-6 h-10 border-l-2 ${below ? 'border-dashed border-high' : 'border-ink'}`}
      style={{ left }}
    >
      <span
        className={`absolute right-1.5 text-sm whitespace-nowrap text-ink-soft ${below ? '-bottom-4' : '-top-5'}`}
      >
        {label}
      </span>
    </div>
  )
}
