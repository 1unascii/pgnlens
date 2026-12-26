import { describe, it, expect } from 'vitest'
import { parseLine } from './useTopMoves'

describe('parseLine', () => {
    it('reads the rank, line and eval for White', () => {
        expect(parseLine('info depth 16 seldepth 20 multipv 2 score cp 31 nodes 9 pv e2e4 e7e5 g1f3', true)).toEqual({
            rank: 2, line: { uci: 'e2e4', pv: ['e2e4', 'e7e5', 'g1f3'], cp: 31, depth: 16 },
        })
    })

    it("flips Black's eval", () => {
        expect(parseLine('info depth 12 multipv 1 score cp 50 pv e7e5', false)?.line.cp).toBe(-50)
    })

    it('ignores lines without a move', () => {
        expect(parseLine('info depth 0 score mate 0', true)).toBeNull()
        expect(parseLine('bestmove e2e4', true)).toBeNull()
    })
})
