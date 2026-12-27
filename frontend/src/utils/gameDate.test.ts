import { describe, it, expect } from 'vitest'
import { formatPlayed } from './gameDate'

describe('formatPlayed', () => {
    it('shows the date and time, in local time', () => {
        const local = new Date(Date.UTC(2026, 0, 5, 21, 20, 47))
        expect(formatPlayed('2026-01-05', '21:20:47', 'en-US'))
            .toBe(local.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }))
    })

    it('shows just the date with no time', () => {
        expect(formatPlayed('2026-01-05', null, 'en-US')).toBe('Jan 5, 2026')
    })

    it('shows nothing for a missing date', () => {
        expect(formatPlayed('', '21:20:47')).toBe('')
    })
})
