import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useTapToMove } from './useTapToMove'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('useTapToMove', () => {
    it('tap a piece, then a square it can go to: plays the move through the drop handler', () => {
        const onDrop = vi.fn(() => true)
        const { result } = renderHook(() => useTapToMove(START, onDrop))
        act(() => result.current.onSquareClick({ square: 'e2' }))
        expect(result.current.selected).toBe('e2')
        expect(Object.keys(result.current.squareStyles).sort()).toEqual(['e2', 'e3', 'e4'])
        act(() => result.current.onSquareClick({ square: 'e4' }))
        expect(onDrop).toHaveBeenCalledWith({ sourceSquare: 'e2', targetSquare: 'e4' })
        expect(result.current.selected).toBeNull()
    })

    it("can't pick the other side's piece or an empty square", () => {
        const { result } = renderHook(() => useTapToMove(START, vi.fn(() => true)))
        act(() => result.current.onSquareClick({ square: 'e7' }))
        expect(result.current.selected).toBeNull()
        act(() => result.current.onSquareClick({ square: 'e4' }))
        expect(result.current.selected).toBeNull()
    })

    it('tapping another of your pieces switches to it; tapping it again lets go', () => {
        const { result } = renderHook(() => useTapToMove(START, vi.fn(() => true)))
        act(() => result.current.onSquareClick({ square: 'e2' }))
        act(() => result.current.onSquareClick({ square: 'g1' }))
        expect(result.current.selected).toBe('g1')
        act(() => result.current.onSquareClick({ square: 'g1' }))
        expect(result.current.selected).toBeNull()
    })

    it('does nothing when it is not your turn, and forgets a pick once the position changes', () => {
        const onDrop = vi.fn(() => true)
        const { result, rerender } = renderHook(({ fen, on }) => useTapToMove(fen, onDrop, on),
            { initialProps: { fen: START, on: false } })
        act(() => result.current.onSquareClick({ square: 'e2' }))
        expect(result.current.selected).toBeNull()
        rerender({ fen: START, on: true })
        act(() => result.current.onSquareClick({ square: 'e2' }))
        expect(result.current.selected).toBe('e2')
        rerender({ fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', on: true })
        expect(result.current.selected).toBeNull()
    })
})
