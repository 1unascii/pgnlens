import { describe, it, expect, beforeEach } from 'vitest'
import { cachedEval, clearEvalCache, positionKey, storeEval } from './evalCache'

beforeEach(() => clearEvalCache())

describe('evalCache', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'

    it('remembers an eval by position, whatever the move counters', () => {
        storeEval(fen, 30, 14)
        expect(cachedEval(fen.replace('0 1', '3 9'))).toEqual({ cp: 30, depth: 14 })
        expect(positionKey(fen)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -')
    })

    it('keeps the deeper eval', () => {
        storeEval(fen, 30, 20)
        storeEval(fen, 99, 10)
        expect(cachedEval(fen)).toEqual({ cp: 30, depth: 20 })
        storeEval(fen, 25, 22)
        expect(cachedEval(fen)).toEqual({ cp: 25, depth: 22 })
    })

    it('knows nothing about a new position', () => {
        expect(cachedEval(fen)).toBeNull()
    })
})
