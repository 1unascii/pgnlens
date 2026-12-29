import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { Chess } from 'chess.js'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import GameView from './GameView'
import { cachedEval, clearEvalCache } from '../utils/evalCache'

// Mock chessboard since it needs canvas/WebGL
vi.mock('react-chessboard', () => ({
    Chessboard: ({ options }: { options: { position: string } }) => <div data-testid="chessboard">{options.position}</div>,
}))

// A Stockfish that answers every search with three legal moves (e4, d4, Nf3 when it can),
// scored +0.40, +0.30, +0.20 for the side to move
class FakeStockfish {
    onmessage: ((event: { data: string }) => void) | null = null
    fen = new Chess().fen()
    postMessage(command: string) {
        if (command.startsWith('position fen ')) this.fen = command.slice('position fen '.length)
        if (!command.startsWith('go')) return
        const chess = new Chess(this.fen)
        const legal = chess.moves({ verbose: true }).map(m => m.from + m.to + (m.promotion ?? ''))
        const picks = [...['e2e4', 'd2d4', 'g1f3'].filter(m => legal.includes(m)), ...legal].slice(0, 3)
        setTimeout(() => {
            picks.forEach((uci, i) => this.onmessage?.({ data: `info depth 16 multipv ${i + 1} score cp ${40 - 10 * i} nodes 1 pv ${uci}` }))
            this.onmessage?.({ data: `bestmove ${picks[0]}` })
        }, 0)
    }
    terminate() {}
}

const mockGame = {
    id: 1,
    event: 'Test',
    site: 'Test',
    date: '2024-01-01',
    round: null,
    white_player: 'TestPlayer',
    black_player: 'Opponent',
    result: '1-0',
    white_elo: 1000,
    black_elo: 1000,
    time_control: '600',
    end_time: null,
    termination: 'TestPlayer won by checkmate',
    eco_code: 'C50',
    first_moves: 'e2e4 e7e5',
    opening_category: 'Open Game',
    fen_matches_array: ['Italian Game'],
    opening_line: 'Italian Game',
    opening_family: 'Italian Game',
    analysis_complete: true,
    moves: [
        {
            move_number: 1,
            white_move: 'e2e4',
            black_move: 'e7e5',
            white_eval: 30,
            black_eval: 20,
            white_classification: 'book',
            black_classification: 'book',
        },
    ],
}

beforeEach(() => {
    vi.restoreAllMocks()
    vi.stubGlobal('Worker', FakeStockfish)
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => (key === 'authToken' ? 'abc' : null),
        setItem: () => {},
        removeItem: () => {},
    })
    clearEvalCache()
    // Mock fetch to return game data and eco.json
    // eco.json needs at least one entry so the FEN computation loop runs
    const mockEco: Record<string, { eco: string, name: string }> = {
        'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1': { eco: 'B00', name: 'Kings Pawn' },
    }
    global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/data/eco.json')) {
            return Promise.resolve({
                json: () => Promise.resolve(mockEco),
            })
        }
        if (url.includes('/api/games/1/analyze')) {
            return Promise.resolve({
                ok: true,
                json: () => Promise.resolve({ game_id: 1, moves: mockGame.moves }),
            })
        }
        return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(mockGame),
        })
    })
    // Mock Audio
    vi.stubGlobal('Audio', class { play() { return Promise.resolve() } })
})

function renderGameView() {
    return render(
        <MemoryRouter initialEntries={['/games/1']}>
            <Routes>
                <Route path="/games/:id" element={<GameView />} />
            </Routes>
        </MemoryRouter>
    )
}

describe('GameView', () => {

    it('shows loading initially', () => {
        // Override fetch to never resolve
        global.fetch = vi.fn().mockReturnValue(new Promise(() => {}))
        renderGameView()
        expect(screen.getByText('Loading...')).toBeInTheDocument()
    })

    it('sends the login token, since games are private', async () => {
        renderGameView()
        await screen.findByTestId('chessboard')
        expect(global.fetch).toHaveBeenCalledWith('/api/games/1/', { headers: { Authorization: 'Token abc' } })
    })

    it.each([[401, /to see this game/], [404, /isn't in any of your reports/], [500, /Couldn't load/]])(
        'explains a %i instead of loading forever', async (status, message) => {
            global.fetch = vi.fn().mockImplementation((url: string) => Promise.resolve({
                ok: !url.includes('/api/'), status, json: () => Promise.resolve({}),
            }))
            renderGameView()
            expect(await screen.findByText(message)).toBeInTheDocument()
        })

    it('renders the chessboard after data loads', async () => {
        renderGameView()
        expect(await screen.findByTestId('chessboard')).toBeInTheDocument()
    })

    it('renders player names', async () => {
        renderGameView()
        expect(await screen.findByText('TestPlayer')).toBeInTheDocument()
        expect(screen.getByText('Opponent')).toBeInTheDocument()
    })

    it('renders the result and termination', async () => {
        renderGameView()
        expect(await screen.findByText(/1-0 — TestPlayer won by checkmate/)).toBeInTheDocument()
    })

    it("shows Stockfish's top three moves with their pieces", async () => {
        renderGameView()
        const best = await screen.findByTitle('Play e4')
        expect(best.querySelector('img')).toHaveAttribute('alt', 'wP')
        expect(screen.getByTitle('Play d4')).toBeInTheDocument()
        expect(screen.getByTitle('Play Nf3').querySelector('img')).toHaveAttribute('alt', 'wN')
        expect(screen.getByText('+0.40')).toBeInTheDocument()
    })

    it("playing the game's own next move just steps forward", async () => {
        renderGameView()
        fireEvent.click(await screen.findByTitle('Play e4'))
        expect(await screen.findByText('Move 1 / 2')).toBeInTheDocument()
        expect(screen.queryByText(/Exploring from/)).not.toBeInTheDocument()
    })

    it('playing another move explores it, and Back to game returns', async () => {
        renderGameView()
        fireEvent.click(await screen.findByTitle('Play d4'))
        expect(await screen.findByText('Exploring from the start: 1. d4')).toBeInTheDocument()
        expect(screen.getByTestId('chessboard').textContent).toBe('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1')
        // keep exploring from there: Black's top move (the fake engine's first legal move)
        fireEvent.click(await screen.findByTitle('Play Nc6'))
        expect(await screen.findByText('Exploring from the start: 1. d4 Nc6')).toBeInTheDocument()
        fireEvent.click(screen.getByText('↩ Back to game'))
        expect(screen.getByTestId('chessboard').textContent).toBe(new Chess().fen())
        expect(screen.queryByText(/Exploring from/)).not.toBeInTheDocument()
    })

    it("puts the game's evals in the eval cache for other boards", async () => {
        renderGameView()
        await screen.findByTestId('chessboard')
        const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
        await waitFor(() => expect(cachedEval(afterE4)).toEqual({ cp: 30, depth: 22 }))
    })
})
