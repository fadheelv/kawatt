import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { AlertList } from '../components/AlertList'
import { PageTitle, Section } from '../components/Page'
import { StateNotice } from '../components/StateNotice'
import { statusLabel } from '../components/StatusBadge'
import { ApiError, useAlerts, useSummary, type Alert, type AlertKind } from '../lib/api'
import { spanInDay } from '../lib/day'
import { formatFactoryTime } from '../lib/format'

const KINDS: AlertKind[] = ['high_usage', 'off_hours', 'offline']

export function Alerts() {
  const [params, setParams] = useSearchParams()
  const summary = useSummary()
  const machines = summary.data?.machines
  const names = new Map(machines?.map((m) => [m.slug, m.name]))

  const kind = KINDS.find((k) => k === params.get('kind'))
  const wanted = params.get('machine') ?? undefined
  const machine = !machines || (wanted && names.has(wanted)) ? wanted : undefined
  const alerts = useAlerts({ machine, kind })
  const items = alerts.data?.pages.flatMap((page) => page.items)
  const unknownMachine = alerts.error instanceof ApiError && alerts.error.status === 404

  function choose(name: 'machine' | 'kind', value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next, { replace: true })
  }

  return (
    <>
      <StateNotice
        summary={summary.data}
        failed={summary.isError || (alerts.isError && !unknownMachine)}
      />
      <div>
        <PageTitle title="Alerts">
          <p>
            Every time a machine used far more power than usual, ran while the factory should be
            closed, or went silent.
          </p>
        </PageTitle>
        <div className="mb-8 grid items-end gap-x-4 gap-y-3 sm:grid-cols-[15rem_15rem_auto] sm:justify-start">
          <Filter label="Machine" value={machine ?? ''} onChange={(v) => choose('machine', v)}>
            <option value="">All machines</option>
            {machines
              ? machines.map((m) => (
                  <option key={m.slug} value={m.slug}>
                    {m.name}
                  </option>
                ))
              : machine && <option value={machine}>{machine}</option>}
          </Filter>
          <Filter label="Type" value={kind ?? ''} onChange={(v) => choose('kind', v)}>
            <option value="">All types</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {statusLabel(k)}
              </option>
            ))}
          </Filter>
          {(machine || kind) && (
            <button
              type="button"
              onClick={() => setParams({}, { replace: true })}
              className="cursor-pointer justify-self-start py-2 font-medium underline underline-offset-4"
            >
              Clear filters
            </button>
          )}
        </div>
        {!items && !alerts.isError && <p className="py-8">Loading…</p>}
        {items?.length === 0 && (
          <p className="py-8 text-ink-soft">
            {machine || kind ? 'No alerts match these filters' : 'No alerts in this replay yet'}
          </p>
        )}
        {items && items.length > 0 && (
          <div className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-soft">
            <p>Times are factory time (Brazil).</p>
            <p className="flex items-center gap-2">
              <span className="h-3 w-1.5 bg-alert" aria-hidden="true" /> Alert
            </p>
            <p className="flex items-center gap-2">
              <span className="h-3 w-1.5 bg-ink" aria-hidden="true" /> No sensor data
            </p>
            <p className="flex items-center gap-2">
              <span className="h-3 w-5 bg-line" aria-hidden="true" /> Closed hours
            </p>
          </div>
        )}
        {[...byDay(items ?? [])].map(([day, group]) => (
          <Section
            key={day}
            title={day}
            aside={<DayStrip alerts={group} now={summary.data?.factory_time ?? null} />}
          >
            <AlertList alerts={group} names={names} />
          </Section>
        ))}
        {alerts.hasNextPage && (
          <button
            type="button"
            disabled={alerts.isFetchingNextPage}
            onClick={() => alerts.fetchNextPage()}
            className="mt-4 cursor-pointer rounded-md border border-ink-soft px-4 py-2 font-medium hover:bg-shade"
          >
            Show older alerts
          </button>
        )}
      </div>
    </>
  )
}

/** Where in the day the alerts were. The factory closes from 17:00 to 21:00 on weekdays. */
function DayStrip({ alerts, now }: { alerts: Alert[]; now: string | null }) {
  const weekend = /^S/.test(formatFactoryTime(alerts[0]!.opened_at))
  return (
    <div className="mt-3 max-w-xs text-xs text-ink-soft" aria-hidden="true">
      <div className="relative h-6 border-b border-line-dark">
        {!weekend && (
          <span
            className="absolute inset-y-0 bg-line"
            style={{ left: `${(17 / 24) * 100}%`, width: `${(4 / 24) * 100}%` }}
          />
        )}
        {alerts.map((alert) => {
          const [start, length] = spanInDay(
            alert.opened_at,
            alert.closed_at ?? now ?? alert.opened_at,
          )
          return (
            <span
              key={alert.id}
              className={`absolute bottom-0 min-w-1 ${alert.kind === 'offline' ? 'z-10 h-2 bg-ink' : 'h-4 bg-alert'}`}
              style={{ left: `${start * 100}%`, width: `${length * 100}%` }}
            />
          )
        })}
      </div>
      <div className="mt-1 flex justify-between">
        <span>00:00</span>
        <span>12:00</span>
        <span>24:00</span>
      </div>
    </div>
  )
}

function byDay(alerts: Alert[]): Map<string, Alert[]> {
  const days = new Map<string, Alert[]>()
  for (const alert of alerts) {
    const day = formatFactoryTime(alert.opened_at).split(',')[0]!
    days.set(day, [...(days.get(day) ?? []), alert])
  }
  return days
}

function Filter(props: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="min-w-0 text-sm font-medium">
      {props.label}
      <span className="relative mt-1.5 block">
        <select
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
          className="h-11 w-full cursor-pointer appearance-none truncate rounded-md border border-line-dark bg-paper pr-10 pl-3 text-base font-normal hover:border-ink"
        >
          {props.children}
        </select>
        <svg
          viewBox="0 0 12 12"
          className="pointer-events-none absolute top-1/2 right-3.5 size-3 -translate-y-1/2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          aria-hidden="true"
        >
          <path d="M1.5 4 6 8.5 10.5 4" />
        </svg>
      </span>
    </label>
  )
}
