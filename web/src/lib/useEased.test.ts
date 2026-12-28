import { expect, test } from 'vitest'
import { glide } from './useEased'

test('gliding covers a part of the way in every frame and then arrives exactly', () => {
  const goal = [100, 40]
  const next = glide([100, 0], goal, 16)
  expect(next[0]).toBe(100)
  expect(next[1]).toBeGreaterThan(0)
  expect(next[1]).toBeLessThan(40)
  expect(glide([100, 39.999], goal, 16)).toBe(goal)
})

test('two short frames cover the same way as a long one', () => {
  const twice = glide(glide([0, 0], [0, 40], 8), [0, 40], 8)
  expect(twice[1]).toBeCloseTo(glide([0, 0], [0, 40], 16)[1]!)
})

test('when the replay restarts, nothing glides through the days between', () => {
  const goal = [100, 40]
  expect(glide([900, 0], goal, 16)).toBe(goal)
  expect(glide([100], goal, 16)).toBe(goal)
})
