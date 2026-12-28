import { QueryClient, keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'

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

async function get<T>(path: string, params: Record<string, string | undefined> = {}): Promise<T> {
  const url = new URL(path, BASE_URL)
  for (const [name, value] of Object.entries(params)) {
    if (value) url.searchParams.set(name, value)
  }
  const response = await fetch(url.toString(), { signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new ApiError(response.status)
  return response.json() as Promise<T>
}

export function useSummary() {
  return useQuery({ queryKey: ['summary'], queryFn: () => get<Summary>('/summary') })
}

export interface Range {
  key: string
  from?: string
  to?: string
}

/** Without a start the server picks its default range of 48 hours. */
export function useSeries(slug: string, range: Range) {
  return useQuery({
    queryKey: ['series', slug, range.key, Boolean(range.from)],
    queryFn: () =>
      get<Series>(`/machines/${encodeURIComponent(slug)}/series`, {
        from: range.from,
        to: range.to,
      }),
    // Keep the chart while another range loads, but never show another machine's data.
    placeholderData: (previous, query) =>
      query?.queryKey[1] === slug ? keepPreviousData(previous) : undefined,
  })
}

export function useAlerts(filters: AlertFilters, limit = 25) {
  return useInfiniteQuery({
    queryKey: ['alerts', filters.machine ?? '', filters.kind ?? '', limit],
    queryFn: ({ pageParam }) =>
      get<AlertPage>('/alerts', {
        machine: filters.machine,
        kind: filters.kind,
        cursor: pageParam,
        limit: String(limit),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  })
}

export function useForecasts() {
  return useQuery({ queryKey: ['forecasts'], queryFn: () => get<Forecasts>('/forecasts') })
}
