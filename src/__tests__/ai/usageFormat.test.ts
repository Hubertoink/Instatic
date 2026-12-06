import { expect, test } from 'bun:test'
import { formatCost, formatNumber } from '@admin/ai/usageFormat'

test('rounds counts to whole numbers and groups them for the current locale', () => {
  expect(formatNumber(1234.6)).toBe((1235).toLocaleString())
})

test('rounds USD spend to cents and distinguishes zero from positive sub-cent amounts', () => {
  expect(formatCost(0)).toBe('$0.00')
  expect(formatCost(0.004)).toBe('< $0.01')
  expect(formatCost(0.01)).toBe('$0.01')
  expect(formatCost(0.125)).toBe('$0.13')
  expect(formatCost(12.3456)).toBe('$' + (12.35).toLocaleString())
})
