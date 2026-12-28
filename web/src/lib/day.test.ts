import { expect, test } from 'vitest'
import { factoryDay } from '../test/data'
import {
  branches,
  expectedSoFar,
  gridLines,
  groupPower,
  periodsOf,
  slotAt,
  slotTime,
  totalAt,
  workedExample,
} from './day'

test('the total is unknown when a machine has no reading', () => {
  const day = factoryDay({
    power: [
      [60, 60],
      [30, null],
    ],
  })
  expect(totalAt(day, 0)).toBe(90)
  expect(totalAt(day, 1)).toBeNull()
})

test('machines outside the two pelletizers share one group', () => {
  const day = factoryDay({
    slugs: ['pelletizer-1', 'pelletizer-2', 'exhaust-fan-1', 'contactor-1'],
    power: [[100], [90], [10], [3]],
  })
  expect(groupPower(day).map((g) => [g.key, g.kw])).toEqual([
    ['pelletizer-1', [100]],
    ['pelletizer-2', [90]],
    ['others', [13]],
  ])
})

test('a group is missing only when all its machines are missing', () => {
  const day = factoryDay({
    slugs: ['exhaust-fan-1', 'exhaust-fan-2'],
    power: [
      [10, null, null],
      [16, 16, null],
    ],
  })
  expect(groupPower(day)[0]!.kw).toEqual([26, 16, null])
})

test('a time finds its slot, and times outside the data find none', () => {
  const day = factoryDay({ power: [[1, 2, 3, 4]] })
  expect(slotAt(day, slotTime(day, 2))).toBe(2)
  expect(slotAt(day, slotTime(day, 0) - 1)).toBeNull()
  expect(slotAt(day, slotTime(day, 4))).toBeNull()
})

test('expected energy counts whole hours and the started part of an hour', () => {
  const day = factoryDay({ expected: Array(24).fill(100) })
  const midnight = Date.parse(day.midnight!)
  expect(expectedSoFar(day, midnight + 2.5 * 3_600_000)).toBe(250)
  expect(expectedSoFar({ ...day, expected_kw: null }, midnight)).toBeNull()
})

test('neighbouring marked slots become one period', () => {
  expect(periodsOf([false, true, true, false, true])).toEqual([
    [1, 3],
    [4, 5],
  ])
})

test('branches leave the supply side by side and as thick as their power', () => {
  const rows = branches([300, 150, null, 0], { scaleKw: 600, bundle: 120, row: 60 })
  expect(rows.map((r) => r.thickness)).toEqual([60, 30, 0, 0])
  // The second starts where the first ends, with a small space between them.
  expect(rows[1]!.from - rows[1]!.thickness / 2).toBeGreaterThan(
    rows[0]!.from + rows[0]!.thickness / 2,
  )
  expect(rows.map((r) => r.to)).toEqual([30, 90, 150, 210])
})

test('a small load stays visible', () => {
  expect(branches([600, 2.5], { scaleKw: 600, bundle: 120, row: 60 })[1]!.thickness).toBe(2)
})

test('the worked example follows the last slot in which the machine ran', () => {
  const day = factoryDay({ power: [[240, 200, 0]] })
  expect(workedExample(day)).toMatchObject({ phaseKw: 200 / 3, kw: 200, kwh: 50 })
  expect(workedExample(factoryDay({ power: [[0, null]] }))).toBeNull()
})

test('grid lines are round numbers below the largest value', () => {
  expect(gridLines(610)).toEqual([0, 200, 400, 600])
  expect(gridLines(338)).toEqual([0, 100, 200, 300])
  expect(gridLines(20)).toEqual([0, 5, 10, 15, 20])
  expect(gridLines(3.7)).toEqual([0, 1, 2, 3])
})
