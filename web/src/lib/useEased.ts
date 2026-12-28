import { useEffect, useRef, useState } from 'react'

/** Time in which about two thirds of a movement is done. */
const EASE_MS = 80
const CLOSE = 0.01
/** The first value is the present in 15-minute slots. A larger jump than a day is a new replay. */
const DAY_SLOTS = 96

/** Moves all values towards the goal, equally fast at any frame rate. */
export function glide(from: number[], goal: number[], ms: number): number[] {
  if (from.length !== goal.length || Math.abs(from[0]! - goal[0]!) > DAY_SLOTS) return goal
  const part = 1 - Math.exp(-ms / EASE_MS)
  const next = from.map((value, i) => value + (goal[i]! - value) * part)
  return next.every((value, i) => Math.abs(value - goal[i]!) < CLOSE) ? goal : next
}

const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i])

function prefersStillness(): boolean {
  return !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** For drawing only: the values on their way to the goal. Numbers in text use the real ones. */
export function useEased(goal: number[]): number[] {
  const [shown, setShown] = useState(goal)
  const [still] = useState(prefersStillness)
  const moving = useRef({ at: goal, goal, frame: 0, last: 0 })

  useEffect(() => {
    const m = moving.current
    m.goal = goal
    if (still || m.frame || same(m.at, goal)) return
    m.last = performance.now()
    const step = (time: number) => {
      // After a pause of the browser, the movement goes on instead of jumping.
      m.at = glide(m.at, m.goal, Math.min(50, Math.max(0, time - m.last)))
      m.last = time
      m.frame = same(m.at, m.goal) ? 0 : requestAnimationFrame(step)
      setShown(m.at)
    }
    m.frame = requestAnimationFrame(step)
  })

  useEffect(() => {
    const m = moving.current
    return () => {
      cancelAnimationFrame(m.frame)
      m.frame = 0
    }
  }, [])

  return still ? goal : shown
}
