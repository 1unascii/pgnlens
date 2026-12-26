import { describe, it, expect } from 'vitest'
import { materialAdvantage } from './chessHelpers'

describe('materialAdvantage', () => {
    it('is level at the start', () => {
        expect(materialAdvantage('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(0)
    })

    it('counts White two pawns up as +2', () => {
        expect(materialAdvantage('rnbqkbnr/pppppp2/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(2)
    })

    it('is negative when Black is ahead (White lost a knight for a pawn)', () => {
        expect(materialAdvantage('rnbqkbnr/ppppppp1/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1')).toBe(-2)
    })

    it('counts a promoted pawn as the piece it became', () => {
        // White has promoted to a second queen: queen (9) instead of a pawn (1)
        expect(materialAdvantage('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPQ/RNBQKBNR w KQkq - 0 1')).toBe(8)
    })
})
