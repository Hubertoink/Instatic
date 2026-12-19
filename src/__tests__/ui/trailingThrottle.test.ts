/**
 * Leading + trailing throttle used by burst-prone callbacks (color-picker
 * drags). The first call fires immediately, a burst coalesces to its LATEST
 * arguments, and `flush` delivers a pending trailing call at once.
 */
import { describe, expect, it, jest } from 'bun:test'
import { createTrailingThrottle } from '@ui/lib/trailingThrottle'

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

describe('createTrailingThrottle', () => {
  it('fires the first call immediately (single clicks stay instant)', () => {
    const calls: number[] = []
    const throttle = createTrailingThrottle((n: number) => calls.push(n), 50)
    throttle.call(1)
    expect(calls).toEqual([1])
  })

  it('coalesces a burst into one trailing fire with the latest arguments', async () => {
    const calls: number[] = []
    const throttle = createTrailingThrottle((n: number) => calls.push(n), 40)
    for (let i = 1; i <= 10; i++) throttle.call(i)
    expect(calls).toEqual([1])
    await sleep(80)
    expect(calls).toEqual([1, 10])
  })

  it('fires once per window with the latest value during a steady drag', () => {
    jest.useFakeTimers()
    try {
      const calls: number[] = []
      const throttle = createTrailingThrottle((n: number) => calls.push(n), 40)
      for (let i = 1; i <= 20; i++) {
        throttle.call(i)
        jest.advanceTimersByTime(10)
      }
      // The leading call fires at 0 ms, then the latest value every 40 ms.
      expect(calls).toEqual([1, 4, 8, 12, 16, 20])
      jest.advanceTimersByTime(80)
      expect(calls).toHaveLength(6)
    } finally {
      jest.useRealTimers()
    }
  })

  it('flush delivers a pending trailing call immediately', () => {
    const calls: number[] = []
    const throttle = createTrailingThrottle((n: number) => calls.push(n), 1000)
    throttle.call(1)
    throttle.call(2)
    expect(calls).toEqual([1])
    throttle.flush()
    expect(calls).toEqual([1, 2])
    // Nothing left pending afterwards.
    throttle.flush()
    expect(calls).toEqual([1, 2])
  })
})
