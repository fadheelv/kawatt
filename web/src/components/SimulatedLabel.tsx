export function SimulatedLabel({ short = false }: { short?: boolean }) {
  return (
    <span className="rounded border border-line-dark px-1.5 text-sm text-ink-soft">
      {short ? (
        <>
          Simulated<span className="sr-only"> scenario</span>
        </>
      ) : (
        'Simulated scenario'
      )}
    </span>
  )
}
