import { afterEach, describe, expect, it, vi } from 'vitest'
import { entries, keepDemoCurrent, scanSeries } from './data'
import { overview, resolveRange } from './metrics'

/**
 * The demo dataset is built once per process. A server that stays up for weeks
 * used to keep serving the day it started: the 30-day window slid past the end
 * of the data and the demo dashboard read 0 scans to every visitor.
 */
describe('keepDemoCurrent', () => {
  afterEach(() => vi.useRealTimers())

  const thirtyDays = () => overview({ range: resolveRange('30d'), outletId: 'all' })

  it('keeps the 30-day figures when the server has been up for weeks', () => {
    const atStart = thirtyDays()
    expect(atStart.scans).toBeGreaterThan(0)

    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(Date.now() + 40 * 86_400_000))

    // The fault, before the fix: same process, forty days on, nothing in range.
    expect(thirtyDays().scans).toBe(0)

    keepDemoCurrent()
    const later = thirtyDays()
    expect(later.scans).toBe(atStart.scans)
    expect(later.reviews).toBe(atStart.reviews)

    const today = new Date()
    today.setHours(0, 0, 0, 0)
    expect(scanSeries[scanSeries.length - 1].date).toBe(
      new Date(today.getTime() - today.getTimezoneOffset() * 60_000).toISOString().slice(0, 10),
    )
  })

  it('does nothing when the day has not changed', () => {
    const snapshot = entries.map((entry) => entry.createdAt)
    keepDemoCurrent()
    keepDemoCurrent()
    expect(entries.map((entry) => entry.createdAt)).toEqual(snapshot)
  })
})
