import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import GameCard from './GameCard'

// GameCard uses <Link> from react-router, so it needs to be
// wrapped in a Router for tests. MemoryRouter is the test-friendly
// version — it doesn't need a real browser URL.

const sampleGame = {
    id: 1,
    white_player: 'TestPlayer',
    black_player: 'Opponent',
    date: '2024-01-01',
    result: '1-0',
    termination: 'TestPlayer won by checkmate',
    opening_line: 'Italian Game',
    opening_family: 'Italian Game',
}

describe('GameCard', () => {

    it('renders player names', () => {
        render(
            <MemoryRouter>
                <GameCard game={sampleGame} />
            </MemoryRouter>
        )
        expect(screen.getAllByText(/TestPlayer/).length).toBeGreaterThan(0)
        expect(screen.getByText(/Opponent/)).toBeInTheDocument()
    })

    it('renders the date and result', () => {
        render(
            <MemoryRouter>
                <GameCard game={sampleGame} />
            </MemoryRouter>
        )
        expect(screen.getByText(/2024-01-01/)).toBeInTheDocument()
        expect(screen.getByText(/1-0/)).toBeInTheDocument()
    })

    it('links to game page without color when no playerName', () => {
        render(
            <MemoryRouter>
                <GameCard game={sampleGame} />
            </MemoryRouter>
        )
        const link = screen.getByRole('link')
        expect(link).toHaveAttribute('href', '/games/1')
    })

    it('links with color=white when player is white', () => {
        render(
            <MemoryRouter>
                <GameCard game={sampleGame} playerName="TestPlayer" />
            </MemoryRouter>
        )
        const link = screen.getByRole('link')
        expect(link).toHaveAttribute('href', '/games/1?color=white')
    })

    it('links with color=black when player is black', () => {
        render(
            <MemoryRouter>
                <GameCard game={sampleGame} playerName="Opponent" />
            </MemoryRouter>
        )
        const link = screen.getByRole('link')
        expect(link).toHaveAttribute('href', '/games/1?color=black')
    })

    it('shows a thumbnail one move past the opening, from the player\'s side', () => {
        const fen = 'r1bqk2r/1pppbppp/p1n2n2/4p3/B3P3/5N1P/PPPP1PP1/RNBQ1RK1 b kq - 0 6'
        render(
            <MemoryRouter>
                <GameCard game={{ ...sampleGame, preview: { fen, move: '6. h3' } }} playerName="Opponent" />
            </MemoryRouter>
        )
        expect(screen.getByText('after 6. h3')).toBeInTheDocument()
        // Playing Black: the board is turned round, so White's king (g1) is near the top-left
        const squares = screen.getByTestId('mini-board').children
        expect(squares[1].querySelector('img')).toHaveAttribute('alt', 'wK')
    })

    it('has a green border for a win and red for a loss', () => {
        const { rerender } = render(
            <MemoryRouter>
                <GameCard game={sampleGame} playerName="TestPlayer" />
            </MemoryRouter>
        )
        expect(screen.getByRole('link').firstElementChild).toHaveClass('border-green-500')
        rerender(
            <MemoryRouter>
                <GameCard game={sampleGame} playerName="Opponent" />
            </MemoryRouter>
        )
        expect(screen.getByRole('link').firstElementChild).toHaveClass('border-red-500')
    })
})

