import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import OpeningView from './OpeningView'
import { practiceLink } from '../utils/practiceLink'

vi.mock('../utils/playSound', () => ({ default: vi.fn() }))
vi.mock('react-chessboard', () => ({
    Chessboard: ({ options }: { options: { position: string, boardOrientation: string } }) =>
        <div data-testid="board" data-orientation={options.boardOrientation}>{options.position}</div>,
}))

beforeEach(() => {
    // No Stockfish in tests: a worker that never answers
    vi.stubGlobal('Worker', class { postMessage() {} terminate() {} onmessage = null })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: () => Promise.resolve({ moves: [{ uci: 'g8f6', san: 'Nf6', white: 1, draws: 1, black: 1 }] }) }))
})

function renderAt(url: string) {
    render(
        <MemoryRouter initialEntries={[url]}>
            <Routes>
                <Route path="/practice/position" element={<OpeningView />} />
            </Routes>
        </MemoryRouter>
    )
}

describe('practice from a position', () => {
    it('replays the moves that lead there, and you play the given side', async () => {
        renderAt(practiceLink({ moves: ['e4', 'e5', 'Nf3'], side: 'black', title: 'Me vs You, after 2. Nf3' }))
        const board = await screen.findByTestId('board')
        expect(board.textContent).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2')
        expect(board.dataset.orientation).toBe('black')
        expect(screen.getAllByText('Me vs You, after 2. Nf3').length).toBeGreaterThan(0)
        expect(screen.getByText('Nf3')).toBeInTheDocument()   // in the move list
    })

    it('starts from a bare FEN, playing the side to move', async () => {
        const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'
        renderAt(practiceLink({ fen }))
        const board = await screen.findByTestId('board')
        expect(board.textContent).toBe(fen)
        expect(board.dataset.orientation).toBe('white')
        expect(screen.getByText('No moves yet')).toBeInTheDocument()
    })

    it('says so when the position is not legal', async () => {
        renderAt(practiceLink({ moves: ['e4', 'Ke7', 'Qh5', 'Qxh5', 'bogus'] }))
        expect(await screen.findByText("That position isn't a legal chess position.")).toBeInTheDocument()
    })

    it('starts Stockfish at the strength the link asks for', async () => {
        // out of book, so the strength slider shows
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: () => Promise.resolve({ moves: [] }) }))
        renderAt(practiceLink({ fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', elo: 693 }))   // a FEN no other test asks the (cached) book about
        expect(await screen.findByRole('slider')).toHaveValue('693')    // your exact rating, not the nearest level (600)
    })
})

describe('checkmate', () => {
    it('goes away when you take the mating move back', async () => {
        // Fool's mate: as Black, play Qh4# from the book list
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: () => Promise.resolve({ moves: [{ uci: 'd8h4', san: 'Qh4#', white: 1, draws: 1, black: 1 }] }) }))
        renderAt(practiceLink({ moves: ['f3', 'e5', 'g4'], side: 'black' }))
        fireEvent.click(await screen.findByText('Qh4#'))
        const mate = 'Chec\u200Ckmate'
        expect(screen.getByText(mate)).toBeInTheDocument()
        expect(document.querySelector('.bg-red-500\\/40')).not.toBeNull()    // the red screen flash
        const backButtons = screen.getAllByRole('button', { name: '← Back' })
        fireEvent.click(backButtons[backButtons.length - 1])                  // the move list's Back, not the page's
        expect(screen.queryByText(mate)).not.toBeInTheDocument()
        expect(document.querySelector('.bg-red-500\\/40')).toBeNull()
    })
})

describe('eval bar', () => {
    beforeEach(() => {
        const saved: Record<string, string> = {}
        vi.stubGlobal('localStorage', {
            getItem: (key: string) => saved[key] ?? null,
            setItem: (key: string, value: string) => { saved[key] = value },
            removeItem: () => {},
        })
        // A Stockfish that scores every position -0.5 for the side to move
        vi.stubGlobal('Worker', class {
            onmessage: ((event: { data: string }) => void) | null = null
            postMessage(command: string) {
                if (command.startsWith('go')) {
                    setTimeout(() => {
                        this.onmessage?.({ data: 'info depth 14 seldepth 18 score cp -50 nodes 1 pv e2e4' })
                        this.onmessage?.({ data: 'bestmove e2e4' })
                    }, 0)
                }
            }
            terminate() {}
        })
    })

    it('is off until you tick the box, then shows the eval and stays on', async () => {
        renderAt(practiceLink({ moves: ['e4', 'e5'] }))    // a move or two, so the graph has something to draw
        await screen.findByTestId('board')
        expect(screen.queryByText('0.5')).not.toBeInTheDocument()
        fireEvent.click(screen.getByLabelText('Show eval bar'))
        expect(await screen.findByText('0.5')).toBeInTheDocument()
        expect(document.querySelector('svg[viewBox="0 0 300 80"]')).toBeNull()   // no eval graph off a real game
        expect(localStorage.getItem('practiceEvalBar')).toBe('on')
    })
})
