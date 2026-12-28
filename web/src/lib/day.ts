import type { FactoryDay } from './api'

export const SLOT_MS = 15 * 60_000
export const HOUR_MS = 60 * 60_000

/** Below this a machine only shows sensor noise. */
const NOISE_KW = 0.5
const SPACE = 2
const THINNEST = 2

const COLORS: Record<string, string> = {
  'pelletizer-1': 'var(--color-machine-1)',
  'pelletizer-2': 'var(--color-machine-2)',
}
const OTHERS = 'var(--color-machine-3)'

/** The same colour for a machine on every page. The four small machines share one. */
export function machineColor(slug: string): string {
  return COLORS[slug] ?? OTHERS
}

export function hasPower(kw: number | null): kw is number {
  return kw !== null && kw >= NOISE_KW
}

function sum(values: (number | null)[]): number | null {
  return values.every((v) => v !== null) ? values.reduce<number>((a, v) => a + (v ?? 0), 0) : null
}

export function slotCount(day: FactoryDay): number {
  return day.machines[0]?.kw.length ?? 0
}

export function slotTime(day: FactoryDay, slot: number): number {
  return Date.parse(day.start!) + slot * SLOT_MS
}

export function slotAt(day: FactoryDay, time: number): number | null {
  const slot = Math.floor((time - slotTime(day, 0)) / SLOT_MS)
  return slot >= 0 && slot < slotCount(day) ? slot : null
}

/** Unknown as soon as one machine is, because a partial sum looks like a real drop. */
export function totalAt(day: FactoryDay, slot: number): number | null {
  return sum(day.machines.map((m) => m.kw[slot] ?? null))
}

/** The last slot in which any machine ran. */
export function lastRunning(day: FactoryDay): number | null {
  const slot = Math.max(-1, ...day.machines.map((m) => m.kw.findLastIndex(hasPower)))
  return slot < 0 ? null : slot
}

export interface PowerGroup {
  key: string
  name: string
  color: string
  kw: (number | null)[]
}

export function groupPower(day: FactoryDay): PowerGroup[] {
  const groups = new Map<string, { name: string; members: (number | null)[][] }>()
  for (const { slug, name, kw } of day.machines) {
    const own = slug in COLORS
    const key = own ? slug : 'others'
    const group = groups.get(key) ?? { name: own ? name : 'Fans and contactors', members: [] }
    group.members.push(kw)
    groups.set(key, group)
  }
  return [...groups].map(([key, { name, members }]) => ({
    key,
    name,
    color: machineColor(key),
    kw: Array.from({ length: slotCount(day) }, (_, slot) => {
      const known = members.map((kw) => kw[slot] ?? null).filter((v) => v !== null)
      return known.length ? known.reduce((a, b) => a + b, 0) : null
    }),
  }))
}

export function gridLines(max: number): number[] {
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((s) => max / s < 5) ?? 1000
  return Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step)
}

/** Start and end of every run of true values. */
export function periodsOf(marks: boolean[]): [number, number][] {
  const periods: [number, number][] = []
  marks.forEach((marked, i) => {
    if (!marked) return
    const last = periods.at(-1)
    if (last?.[1] === i) last[1] = i + 1
    else periods.push([i, i + 1])
  })
  return periods
}

export function expectedSoFar(day: FactoryDay, now: number): number | null {
  if (!day.expected_kw || !day.midnight) return null
  const hours = (now - Date.parse(day.midnight)) / HOUR_MS
  return day.expected_kw.reduce(
    (total, kw, hour) => total + kw * Math.min(1, Math.max(0, hours - hour)),
    0,
  )
}

export interface Branch {
  /** Middle of the wire at the supply and at the machine. */
  from: number
  to: number
  thickness: number
}

/** Wires leave the supply as one bundle and end at the middle of their machine's row. */
export function branches(
  powers: (number | null)[],
  { scaleKw, bundle, row }: { scaleKw: number; bundle: number; row: number },
): Branch[] {
  const thickness = powers.map((kw) =>
    hasPower(kw) ? Math.max(THINNEST, (kw / scaleKw) * bundle) : 0,
  )
  const height = thickness.reduce((a, t) => a + t, 0) + SPACE * (powers.length - 1)
  let y = (powers.length * row - height) / 2
  return thickness.map((t, i) => {
    const from = y + t / 2
    y += t + SPACE
    return { from, to: (i + 0.5) * row, thickness: t }
  })
}

export interface Example {
  name: string
  time: number
  phaseKw: number
  kw: number
  kwh: number
}

/** The latest slot of the first machine in which it ran, to show the arithmetic with real numbers. */
export function workedExample(day: FactoryDay): Example | null {
  const machine = day.machines[0]
  const slot = machine ? machine.kw.findLastIndex((kw) => kw !== null && kw >= 20) : -1
  if (!machine || slot < 0) return null
  const kw = machine.kw[slot]!
  return { name: machine.name, time: slotTime(day, slot), phaseKw: kw / 3, kw, kwh: kw / 4 }
}
