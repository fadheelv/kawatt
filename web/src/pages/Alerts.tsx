import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { AlertList } from '../components/AlertList'
import { StateNotice } from '../components/StateNotice'
import { statusLabel } from '../components/StatusBadge'
import { ApiError, useAlerts, useSummary, type AlertKind } from '../lib/api'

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
      <div className="rounded-lg bg-panel p-5 sm:p-8">
        <h1 className="text-4xl font-extrabold sm:text-5xl">Alerts</h1>
        <p className="mt-3 max-w-prose text-ink-soft">
          Every time a machine used far more power than usual, ran while the factory should be
          closed, or went silent.
        </p>
        <div className="mt-6 flex flex-wrap items-end gap-4 border-b border-cabinet pb-5">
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
              className="cursor-pointer py-2 underline underline-offset-4"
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
        {items && items.length > 0 && <AlertList alerts={items} names={names} />}
        {alerts.hasNextPage && (
          <button
            type="button"
            disabled={alerts.isFetchingNextPage}
            onClick={() => alerts.fetchNextPage()}
            className="mt-4 cursor-pointer rounded border border-ink-soft px-4 py-2 font-medium hover:bg-raised"
          >
            Show older alerts
          </button>
        )}
      </div>
    </>
  )
}

function Filter(props: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="text-sm">
      {props.label}
      <select
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        className="mt-1 block min-w-44 rounded border border-ink-soft bg-raised px-3 py-2 text-base"
      >
        {props.children}
      </select>
    </label>
  )
}
