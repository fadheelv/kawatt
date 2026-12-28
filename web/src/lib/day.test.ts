import { expect, test } from 'vitest'
import { factoryDay } from '../test/data'
import {
  expectedSoFar,
  gridLines,
  groupPower,
  measuredHours,
  periodsOf,
  slotAt,
  slotTime,
  spanInDay,
  totalAt,
  wiresFrom,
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

test('wires continue the stack of the chart and end at the row of their machine', () => {
  const wires = wiresFrom([300, 150, null, 0, 20], { pxPerKw: 0.5, base: 400, row: 60, taper: 0.2 })
  expect(wires.map((w) => w.thickness)).toEqual([150, 75, 0, 0, 10])
  // The last machine lies at the bottom of the stack, so no wires cross.
  expect(wires.map((w) => w.from)).toEqual([240, 352.5, 390, 390, 395])
  expect(wires.map((w) => w.to)).toEqual([30, 90, 150, 210, 270])
  expect(wires.map((w) => w.end)).toEqual([30, 15, 0, 0, 2])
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

test('an alert takes its place in the factory day and stops at midnight', () => {
  expect(spanInDay('2018-03-28T21:00:00Z', '2018-03-28T22:30:00Z')).toEqual([0.75, 0.0625])
  const [start, length] = spanInDay('2018-03-29T02:00:00Z', '2018-03-29T05:00:00Z')
  expect(start + length).toBeCloseTo(1)
})

test('an hour of today counts once all of it was measured', () => {
  const day = factoryDay({ power: [[1, 2, 3, 4, 5, null, 5, 5, 9]] })
  const hours = measuredHours({ ...day, midnight: day.start })
  expect(hours.slice(0, 3)).toEqual([2.5, null, null])
})
