import { describe, it, expect } from 'vitest'
import { graphMoves, parseScore } from './useLiveEval'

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

describe('graphMoves', () => {
    const start = 'S w'
    const lookup = (evals: Record<string, number>) => (fen: string) => evals[fen] ?? null
    it("pairs each move's eval by move number", () => {
        expect(graphMoves([start, 'A b', 'B w', 'C b'], lookup({ 'A b': 30, 'B w': 20 }))).toEqual([
            { white_move: 'x', white_eval: 30, black_move: 'x', black_eval: 20 },
            { white_move: 'x', white_eval: null, black_move: '', black_eval: null },
        ])
    })

    it('starts with a Black move when Black is to move', () => {
        expect(graphMoves(['S b', 'A w'], lookup({ 'A w': -40 }))).toEqual([
            { white_move: '', white_eval: null, black_move: 'x', black_eval: -40 },
        ])
    })

    it('has no rows before a move is made', () => {
        expect(graphMoves([start], lookup({}))).toEqual([])
    })
})
