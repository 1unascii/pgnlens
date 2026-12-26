import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import TutorialBoard from './TutorialBoard'

vi.mock('../utils/playSound', () => ({ default: vi.fn() }))
// The real board needs layout jsdom doesn't have; show the position as text instead
vi.mock('react-chessboard', () => ({
    Chessboard: ({ options }: { options: { position: string } }) => <div data-testid="board">{options.position}</div>,
}))

const courses = {
    courses: [{
        id: 'caro', name: 'Caro-Kann', side: 'black', about: '',
        lines: [{ id: 'advance', name: 'Advance', moves: [['e4', ''], ['c6', 'The Caro-Kann.'], ['d4', ''], ['d5', 'Hit e4.']] }],
    }],
}

beforeEach(() => {
    // jsdom has no scrolling; the move list scrolls to the newest note
    Element.prototype.scrollTo = vi.fn()
    Element.prototype.scrollIntoView = vi.fn()
    const store: Record<string, string> = {}
    Object.defineProperty(globalThis, 'localStorage', {
        value: {
            getItem: vi.fn((k: string) => store[k] ?? null),
            setItem: vi.fn((k: string, v: string) => { store[k] = v }),
            removeItem: vi.fn(),
        },
        writable: true,
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: () => Promise.resolve(courses) }))
})

function renderBoard() {
    render(
        <MemoryRouter initialEntries={['/tutorials/caro/advance?mode=learn']}>
            <Routes>
                <Route path="/tutorials/:courseId/:lineId" element={<TutorialBoard />} />
            </Routes>
        </MemoryRouter>
    )
}

describe('TutorialBoard move navigation', () => {
    it('steps back through the moves played, and forward again', async () => {
        renderBoard()
        // The opponent's first move plays itself; then it's your move
        expect(await screen.findByText('Your move: play the move shown.', {}, { timeout: 2000 })).toBeInTheDocument()

        fireEvent.click(screen.getByTitle('Back (←)'))
        expect(screen.getByText('Looking at the starting position')).toBeInTheDocument()
        expect(screen.getByTestId('board').textContent).toMatch(/^rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP/)
        expect(screen.getByTitle('Back (←)')).toBeDisabled()

        fireEvent.keyDown(window, { key: 'ArrowRight' })
        expect(screen.getByText('Your move: play the move shown.')).toBeInTheDocument()
        expect(screen.getByTitle('Forward (→)')).toBeDisabled()
    })

    it('clicking a played move jumps to it, and End comes back', async () => {
        renderBoard()
        await screen.findByText('Your move: play the move shown.', {}, { timeout: 2000 })
        fireEvent.keyDown(window, { key: 'Home' })
        expect(screen.getByText('Looking at the starting position')).toBeInTheDocument()
        fireEvent.click(screen.getByText('1. e4'))
        expect(screen.getByText('Your move: play the move shown.')).toBeInTheDocument()
    })
})

describe('TutorialBoard eval bar', () => {
    it('is off until you tick the box, then shows the eval and stays on', async () => {
        // A Stockfish that scores every position -0.5 for the side to move
        vi.stubGlobal('Worker', class {
            onmessage: ((event: { data: string }) => void) | null = null
            postMessage(command: string) {
                if (command.startsWith('go')) {
                    setTimeout(() => {
                        this.onmessage?.({ data: 'info depth 14 score cp -50 nodes 1 pv e2e4' })
                        this.onmessage?.({ data: 'bestmove e2e4' })
                    }, 0)
                }
            }
            terminate() {}
        })
        renderBoard()
        await screen.findByTestId('board')
        expect(screen.queryByText('0.5')).not.toBeInTheDocument()
        fireEvent.click(screen.getByLabelText('Show eval bar and graph'))
        expect(await screen.findByText('0.5')).toBeInTheDocument()
        // the eval graph, once White's first move is on the board
        await waitFor(() => expect(document.querySelector('svg[viewBox="0 0 300 80"]')).not.toBeNull(), { timeout: 2000 })
        expect(localStorage.getItem('tutorialEvalBar')).toBe('on')
    })
})
