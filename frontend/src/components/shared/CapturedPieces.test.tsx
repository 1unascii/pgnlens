import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import CapturedPieces from './CapturedPieces'

// 1.e4 d5 2.exd5: White has taken a pawn
const FEN = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2'

describe('CapturedPieces', () => {
    it("shows the pieces a side has taken and its lead", () => {
        render(<CapturedPieces fen={FEN} side="white" />)
        expect(screen.getAllByRole('img').map(i => i.getAttribute('alt'))).toEqual(['bP'])
        expect(screen.getByText('+1')).toBeInTheDocument()
    })

    it('shows nothing for the side that has taken nothing', () => {
        render(<CapturedPieces fen={FEN} side="black" />)
        expect(screen.queryAllByRole('img')).toHaveLength(0)
        expect(screen.queryByText(/^\+/)).toBeNull()
    })
})
