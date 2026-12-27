import { describe, it, expect, vi, beforeEach } from 'vitest'
import { depthForElo, depthForMove, pickRating, loadMyRating } from './engineStrength'

function storage() {
    const store: Record<string, string> = {}
    return {
        getItem: vi.fn((k: string) => store[k] ?? null),
        setItem: vi.fn((k: string, v: string) => { store[k] = v }),
        removeItem: vi.fn(),
    }
}

beforeEach(() => {
    vi.unstubAllGlobals()
    Object.defineProperty(globalThis, 'localStorage', { value: storage(), writable: true })
    Object.defineProperty(globalThis, 'sessionStorage', { value: storage(), writable: true })
})

describe('engine strength from your rating', () => {
    it('picks the depth labelled closest to a rating', () => {
        expect(depthForElo(1500)).toBe(8)
        expect(depthForElo(1234)).toBe(6)     // 1200 is closer than 1400
        expect(depthForElo(100)).toBe(1)
        expect(depthForElo(3500)).toBe(20)
    })

    it('prefers rapid, then blitz, bullet and daily', () => {
        expect(pickRating('me', { blitz: 1100, rapid: 1234 })).toEqual({ username: 'me', timeClass: 'rapid', rating: 1234 })
        expect(pickRating('me', { bullet: 900, daily: 1300 })?.timeClass).toBe('bullet')
        expect(pickRating('me', {})).toBeNull()
    })

    it('needs a saved username', async () => {
        const fetchMock = vi.fn()
        vi.stubGlobal('fetch', fetchMock)
        expect(await loadMyRating()).toBeNull()
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it('fetches your rating once per session', async () => {
        localStorage.setItem('chesscomUsername', '1una5cii')
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ ratings: { rapid: 1234 } }) })
        vi.stubGlobal('fetch', fetchMock)
        expect((await loadMyRating())?.rating).toBe(1234)
        expect((await loadMyRating())?.rating).toBe(1234)
        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(fetchMock.mock.calls[0][0]).toBe('/api/chesscom-rating/?username=1una5cii')
    })

    it('keeps the default when Chess.com is unreachable', async () => {
        localStorage.setItem('chesscomUsername', '1una5cii')
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
        expect(await loadMyRating()).toBeNull()
    })
})

describe('depthForMove', () => {
    it('mixes the two nearest depths in proportion to the rating', () => {
        // 693 is 93/200 of the way from 600 (depth 2) to 800 (depth 3)
        expect(depthForMove(693, () => 0.46)).toBe(3)
        expect(depthForMove(693, () => 0.47)).toBe(2)
        let deeper = 0, n = 0, seed = 1
        const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
        for (; n < 10000; n++) if (depthForMove(693, random) === 3) deeper++
        expect(deeper / n).toBeCloseTo(0.465, 1)
    })

    it('plays a labelled rating at its own depth', () => {
        expect(depthForMove(600, () => 0)).toBe(2)
        expect(depthForMove(600, () => 0.999)).toBe(2)
        expect(depthForMove(1800, () => 0.5)).toBe(10)
    })

    it('stays in range past either end', () => {
        expect(depthForMove(100)).toBe(1)
        expect(depthForMove(3500)).toBe(20)
    })
})
