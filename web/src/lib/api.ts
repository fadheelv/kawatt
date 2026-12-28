import { QueryClient, keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useSource } from './source'

const BASE_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
const POLL_MS = 5000

export type Status = 'offline' | 'off_hours' | 'high_usage' | 'off' | 'normal'
export type AlertKind = 'high_usage' | 'off_hours' | 'offline'

export interface Estimate {
  kwh: number
  low: number | null
  high: number | null
}

export interface MachineNow {
  slug: string
  name: string
  status: Status
  kw: number | null
  usual_kw: number | null
  /** The power or an open alert is simulated. */
  scenario: boolean
}

export interface Summary {
  state: 'waiting' | 'running' | 'stopped'
  factory_time: string | null
  last_ingest_at: string | null
  today: { kwh: number | null; completeness: number; scenario: boolean }
  tomorrow: Estimate | null
  tariff_idr_per_kwh: number | null
  open_alerts: number
  machines: MachineNow[]
}

export interface Point {
  ts: string
  kw: number | null
  usual_kw: number | null
  upper_kw: number | null
  scenario: boolean
}

export interface DayTotal {
  day: string
  kwh: number | null
  completeness: number
  scenario: boolean
}

export interface Series {
  slug: string
  name: string
  points: Point[]
  daily: DayTotal[]
}

export interface Alert {
  id: number
  kind: AlertKind
  machine: string | null
  opened_at: string
  closed_at: string | null
  kw: number | null
  usual_kw: number | null
  scenario: boolean
  reason: string
}

export interface AlertPage {
  items: Alert[]
  next_cursor: string | null
}

export interface Forecasts {
  day: string | null
  model_version: string
  items: (Estimate & { machine: string | null })[]
}

export interface MachineDay {
  slug: string
  name: string
  today_kwh: number | null
  /** One value per 15-minute slot, from the start of the FactoryDay. */
  kw: (number | null)[]
}

/** The last 24 hours of every machine, and what was expected for the current day. */
export interface FactoryDay {
  start: string | null
  midnight: string | null
  /** The next midnight. */
  end: string | null
  machines: MachineDay[]
  simulated: boolean[]
  /** Hours 0 to 23 of the current day. */
  expected_kw: number[] | null
}

/** What the pipeline handled in the current replay. */
export interface Stats {
  replay_from: string | null
  readings: number
  slots: number
  alerts: number
}

export interface AlertFilters {
  machine?: string
  kind?: string
}

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`The server answered ${status}`)
  }
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Polling is the retry. It pauses while the tab is hidden.
        retry: false,
        refetchInterval: (query) =>
          query.state.error instanceof ApiError && query.state.error.status === 404
            ? false
            : POLL_MS,
        staleTime: POLL_MS / 2,
        // A browser that believes it is offline should still try, and show the notice.
        networkMode: 'always',
      },
    },
  })
}

async function getJson<T>(url: URL): Promise<T> {
  const response = await fetch(url.toString(), { signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new ApiError(response.status)
  return response.json() as Promise<T>
}

/** One saved moment of the API, served with the web app. */
function getSaved<T>(name: string): Promise<T> {
  return getJson(new URL(`/snapshot/${name}.json`, window.location.origin))
}

function getLive<T>(path: string, params: Record<string, string | undefined> = {}): Promise<T> {
  const url = new URL(path, BASE_URL)
  for (const [name, value] of Object.entries(params)) {
    if (value) url.searchParams.set(name, value)
  }
  return getJson(url)
}

const SAVED = { refetchInterval: false, staleTime: Infinity } as const

/** Asks the server even while the snapshot is shown, to notice when it is back. */
export function useLiveSummary() {
  return useQuery({
    queryKey: ['live', 'summary'],
    queryFn: () => getLive<Summary>('/summary'),
    refetchInterval: POLL_MS,
  })
}

export function useSummary() {
  const saved = useSource() === 'snapshot'
  const live = useLiveSummary()
  const snapshot = useQuery({
    queryKey: ['snapshot', 'summary'],
    queryFn: () => getSaved<Summary>('summary'),
    enabled: saved,
    ...SAVED,
  })
  return saved ? snapshot : live
}

export interface Range {
  key: string
  from?: string
  to?: string
}

/** Without a start the server picks its default range of 48 hours. */
export function useSeries(slug: string, range: Range) {
  const source = useSource()
  return useQuery({
    queryKey: [source, 'series', slug, range.key, Boolean(range.from)],
    queryFn: () =>
      source === 'snapshot'
        ? getSaved<Series>(`series-${encodeURIComponent(slug)}-${range.key}`)
        : getLive<Series>(`/machines/${encodeURIComponent(slug)}/series`, {
            from: range.from,
            to: range.to,
          }),
    ...(source === 'snapshot' && SAVED),
    // Keep the chart while another range loads, but never show another machine's data.
    placeholderData: (previous, query) =>
      query?.queryKey[0] === source && query.queryKey[2] === slug
        ? keepPreviousData(previous)
        : undefined,
  })
}

/** Filters the way the server does: an alert for all sensors concerns every machine. */
async function getSavedAlerts({ machine, kind }: AlertFilters, limit: number): Promise<AlertPage> {
  const { items } = await getSaved<AlertPage>('alerts')
  const matching = items.filter(
    (a) => (!machine || a.machine === null || a.machine === machine) && (!kind || a.kind === kind),
  )
  return { items: matching.slice(0, limit), next_cursor: null }
}

export function useAlerts(filters: AlertFilters, limit = 25) {
  const source = useSource()
  return useInfiniteQuery({
    queryKey: [source, 'alerts', filters.machine ?? '', filters.kind ?? '', limit],
    queryFn: ({ pageParam }) =>
      source === 'snapshot'
        ? getSavedAlerts(filters, limit)
        : getLive<AlertPage>('/alerts', {
            machine: filters.machine,
            kind: filters.kind,
            cursor: pageParam,
            limit: String(limit),
          }),
    ...(source === 'snapshot' && SAVED),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  })
}

export function useForecasts() {
  const source = useSource()
  return useQuery({
    queryKey: [source, 'forecasts'],
    queryFn: () =>
      source === 'snapshot' ? getSaved<Forecasts>('forecasts') : getLive<Forecasts>('/forecasts'),
    ...(source === 'snapshot' && SAVED),
  })
}

export function useFactoryDay() {
  const source = useSource()
  return useQuery({
    queryKey: [source, 'day'],
    queryFn: () =>
      source === 'snapshot' ? getSaved<FactoryDay>('day') : getLive<FactoryDay>('/factory/day'),
    ...(source === 'snapshot' && SAVED),
  })
}

export function useStats() {
  const source = useSource()
  return useQuery({
    queryKey: [source, 'stats'],
    queryFn: () => (source === 'snapshot' ? getSaved<Stats>('stats') : getLive<Stats>('/stats')),
    ...(source === 'snapshot' && SAVED),
  })
}
