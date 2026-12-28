/** One supply line and three wires, like the overview. */
export function Logo() {
  return (
    <svg viewBox="0 0 28 28" className="size-7" fill="none" aria-hidden="true">
      <path d="M3 2v24" stroke="var(--color-ink)" strokeWidth="3" />
      <path d="M4.5 10.5C15 10.5 15 5.5 27 5.5" stroke="var(--color-machine-1)" strokeWidth="6" />
      <path d="M4.5 16C15 16 15 15 27 15" stroke="var(--color-machine-2)" strokeWidth="5" />
      <path d="M4.5 19.5C15 19.5 15 23 27 23" stroke="var(--color-machine-3)" strokeWidth="2.5" />
    </svg>
  )
}
