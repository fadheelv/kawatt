import type { ReactNode } from 'react'

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-10">
      <h1 className="text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">{title}</h1>
      {children && <div className="mt-4 max-w-2xl space-y-3 text-lg text-ink-soft">{children}</div>}
    </header>
  )
}

/** Every page below the overview has the same two columns: what it is about, and the content. */
export function Section(props: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-x-12 gap-y-4 border-t border-line py-8 lg:grid-cols-[14rem_1fr]">
      <div>
        <h2 className="text-lg leading-snug font-semibold">{props.title}</h2>
        {props.aside}
      </div>
      <div className="min-w-0">{props.children}</div>
    </section>
  )
}

/** One number with its name above and what it means below. */
export function Stat(props: {
  label: ReactNode
  value: string
  large?: boolean
  testId?: string
  children?: ReactNode
}) {
  return (
    <div className="min-w-0">
      <div className="font-medium">{props.label}</div>
      <p
        data-testid={props.testId}
        className={`font-semibold tracking-tight whitespace-nowrap ${props.large ? 'text-5xl leading-none sm:text-6xl' : 'text-2xl leading-tight sm:text-3xl'}`}
      >
        {props.value}
      </p>
      <div className="mt-1.5 text-sm text-ink-soft">{props.children}</div>
    </div>
  )
}
