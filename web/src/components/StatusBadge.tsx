import type { Status } from '../lib/api'

interface Look {
  label: string
  /** The start of a long label, which a list without room for it leaves to screen readers. */
  lead?: string
  color: string
  icon: string
}

const STATUS: Record<Status, Look> = {
  normal: { label: 'Normal', color: 'text-ink-soft', icon: 'M3 8.5 6.5 12 13 4.5' },
  off: { label: 'Off', color: 'text-ink-soft', icon: 'M2 11h4l6-7M12 11h2' },
  high_usage: {
    label: 'High usage',
    color: 'font-semibold text-alert',
    icon: 'M8 14V3M3.5 7.5 8 3l4.5 4.5',
  },
  off_hours: {
    label: 'Running during closed hours',
    lead: 'Running during ',
    color: 'font-semibold text-alert',
    icon: 'M8 1.8a6.2 6.2 0 1 0 0 12.4A6.2 6.2 0 0 0 8 1.8M8 4.5V8l2.5 1.5',
  },
  offline: {
    label: 'No sensor data',
    color: 'font-semibold text-ink',
    icon: 'M2 8h3M11 8h3M6 5l4 6M10 5l-4 6',
  },
}

export function statusLabel(status: Status): string {
  return STATUS[status].label
}

export function StatusBadge({ status, short }: { status: Status; short?: boolean }) {
  const { label, lead, color, icon } = STATUS[status]
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm ${color}`}>
      <svg viewBox="0 0 16 16" className="size-4 shrink-0" aria-hidden="true">
        <path d={icon} fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
      {short && lead ? (
        <span>
          <span className="sr-only">{lead}</span>
          <span className="inline-block first-letter:uppercase">{label.slice(lead.length)}</span>
        </span>
      ) : (
        <span>{label}</span>
      )}
    </span>
  )
}
