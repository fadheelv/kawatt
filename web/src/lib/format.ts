const FACTORY_TZ = 'America/Sao_Paulo'
const MISSING = '–'

const timeParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: FACTORY_TZ,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const dayParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

function parts(format: Intl.DateTimeFormat, date: Date): Record<string, string> {
  return Object.fromEntries(format.formatToParts(date).map((p) => [p.type, p.value]))
}

/** The factory's own time, wherever the visitor is. */
export function formatFactoryTime(iso: string): string {
  const p = parts(timeParts, new Date(iso))
  return `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute}`
}

export function formatFactoryHour(iso: string): string {
  const p = parts(timeParts, new Date(iso))
  return `${p.hour}:${p.minute}`
}

export function formatPeriod(from: string, to: string): string {
  const [start, end] = [formatFactoryTime(from), formatFactoryTime(to)]
  const sameDay = start.split(',')[0] === end.split(',')[0]
  return `${start} to ${sameDay ? formatFactoryHour(to) : end}`
}

/** A calendar day such as 2018-03-28, which has no time zone. */
export function formatDay(day: string): string {
  const p = parts(dayParts, new Date(`${day}T00:00:00Z`))
  return `${p.weekday} ${p.day} ${p.month}`
}

export function formatNumber(value: number): string {
  const digits = Math.abs(value) < 10 && value !== 0 ? 1 : 0
  return value.toLocaleString('en-US', { maximumFractionDigits: digits })
}

export function formatKwh(value: number | null): string {
  return value === null ? MISSING : `${formatNumber(value)} kWh`
}

export function formatKw(value: number | null): string {
  return value === null ? MISSING : `${formatNumber(value)} kW`
}

/** Rounded so that incomplete data never reads as 100%, and some data never as 0%. */
export function formatPercent(share: number): string {
  if (share <= 0) return '0%'
  if (share >= 1) return '100%'
  return `${Math.max(1, Math.floor(share * 100))}%`
}

export function formatRupiah(value: number): string {
  return `Rp ${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
}

export function formatCost(kwh: number, tariff: number): string {
  return formatRupiah(kwh * tariff)
}
