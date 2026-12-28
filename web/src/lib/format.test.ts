import { expect, test } from 'vitest'
import {
  formatCost,
  formatDay,
  formatFactoryTime,
  formatKw,
  formatKwh,
  formatPercent,
  formatPeriod,
} from './format'

test('formats factory time the same with TZ=Asia/Jakarta', () => {
  expect(new Date().getTimezoneOffset()).toBe(-420)
  expect(formatFactoryTime('2018-03-28T17:15:00Z')).toBe('Wed 28 Mar, 14:15')
  expect(formatFactoryTime('2018-03-28T00:05:00-03:00')).toBe('Wed 28 Mar, 00:05')
})

test('formats a plain day without shifting it', () => {
  expect(formatDay('2018-04-02')).toBe('Mon 2 Apr')
})

test('missing values are a dash and zero is zero', () => {
  expect([formatKwh(null), formatKw(null)]).toEqual(['–', '–'])
  expect([formatKwh(0), formatKw(0)]).toEqual(['0 kWh', '0 kW'])
})

test('rounds large values and keeps a decimal for small ones', () => {
  expect(formatKwh(8122.1)).toBe('8,122 kWh')
  expect(formatKw(253.6)).toBe('254 kW')
  expect(formatKw(3.54)).toBe('3.5 kW')
})

test('never rounds incomplete data up to 100%', () => {
  expect(formatPercent(0.998)).toBe('99%')
  expect(formatPercent(1)).toBe('100%')
  expect(formatPercent(0.002)).toBe('1%')
  expect(formatPercent(0)).toBe('0%')
})

test('formats cost in rupiah', () => {
  expect(formatCost(1000, 1500)).toBe('Rp 1,500,000')
})

test('a period names its second day only when it is another day', () => {
  expect(formatPeriod('2018-03-28T17:15:00Z', '2018-03-28T18:45:00Z')).toBe(
    'Wed 28 Mar, 14:15 to 15:45',
  )
  expect(formatPeriod('2018-03-28T17:15:00Z', '2018-03-29T03:15:00Z')).toBe(
    'Wed 28 Mar, 14:15 to Thu 29 Mar, 00:15',
  )
})
