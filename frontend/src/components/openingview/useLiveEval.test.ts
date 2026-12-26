import { describe, it, expect } from 'vitest'
import { parseScore } from './useLiveEval'

describe('parseScore', () => {
    it('reads centipawns for White', () => {
        expect(parseScore('info depth 12 score cp 35 nodes 100 pv e2e4', true)).toBe(35)
    })

    it("flips Black's point of view", () => {
        expect(parseScore('info depth 12 score cp 35 nodes 100 pv e7e5', false)).toBe(-35)
    })

    it('turns mates into ±10000', () => {
        expect(parseScore('info depth 9 score mate 3 pv d1h5', true)).toBe(10000)
        expect(parseScore('info depth 9 score mate -2 pv d1h5', true)).toBe(-10000)
        expect(parseScore('info depth 9 score mate 2 pv d8h4', false)).toBe(-10000)
    })

    it('scores a checkmated side to move as lost', () => {
        expect(parseScore('info depth 0 score mate 0', true)).toBe(-10000)
        expect(parseScore('info depth 0 score mate 0', false)).toBe(10000)
    })

    it('ignores lines without a score', () => {
        expect(parseScore('bestmove e2e4', true)).toBeNull()
        expect(parseScore('info string NNUE enabled', true)).toBeNull()
    })
})
