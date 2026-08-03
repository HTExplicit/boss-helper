import { describe, expect, test } from 'bun:test'

const { calculatePercentage } = await import('../src/domain/statistics')

describe('statistics percentages', () => {
  test('uses a percentage scale independent of the delivery limit', () => {
    expect(calculatePercentage(25, 100)).toBe('25.0')
    expect(calculatePercentage(1, 3)).toBe('33.3')
  })

  test('returns zero instead of NaN when no jobs were processed', () => {
    expect(calculatePercentage(0, 0)).toBe('0.0')
  })
})
