import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Chess } from 'chess.js'
import TutorialIndex from './TutorialIndex'

vi.mock('react-chessboard', () => ({ Chessboard: () => <div data-testid="board" /> }))

const line = (id: string, sans: string) => ({ id, name: id, moves: sans.split(' ').map(s => [s, '']) })
const courses = {
    courses: [
        { id: 'stafford', name: 'Stafford Gambit', side: 'black', about: '', lines: [
            line('a', 'e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6'), line('b', 'e4 e5 Nf3 Nf6 Nxe5 Nc6 Nf3 Qe7'), line('c', 'e4 e5 Nf3 Nf6 Nxe5 Nc6 d4 Nxe5'),
        ] },
        { id: 'caro', name: 'Caro-Kann Defence', side: 'black', about: '', lines: [line('adv', 'e4 c6 d4 d5 e5 Bf5')] },
        { id: 'london', name: 'London System', side: 'white', about: '', lines: [line('main', 'd4 d5 Bf4 Nf6 e3')] },
    ],
}

const uci = (sans: string) => {
    const chess = new Chess()
    return sans.split(' ').map(s => { const m = chess.move(s); return m.from + m.to })
}
// Me as Black in all three Stafford lines, one Caro-Kann, and two Englunds (no course)
const games = [
    { id: 1, white_player: 'x', black_player: 'Me', result: '1-0', opening_moves: uci('e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6'), opening_family: 'Petrov', opening_line: 'Stafford', opening_category: 'Open Game' },
    { id: 2, white_player: 'x', black_player: 'Me', result: '1-0', opening_moves: uci('e4 e5 Nf3 Nf6 Nxe5 Nc6 Nf3 Qe7'), opening_family: 'Petrov', opening_line: 'Stafford', opening_category: 'Open Game' },
    { id: 3, white_player: 'x', black_player: 'Me', result: '1-0', opening_moves: uci('e4 e5 Nf3 Nf6 Nxe5 Nc6 d4 Nxe5'), opening_family: 'Petrov', opening_line: 'Stafford', opening_category: 'Open Game' },
    { id: 4, white_player: 'x', black_player: 'Me', result: '0-1', opening_moves: uci('e4 c6 d4 d5 e5 Bf5'), opening_family: 'Caro-Kann Defense', opening_line: 'Caro-Kann', opening_category: 'Semi-Open Game' },
    { id: 5, white_player: 'x', black_player: 'Me', result: '1-0', opening_moves: uci('d4 e5 dxe5 Nc6'), opening_family: 'Englund Gambit', opening_line: 'Englund Gambit', opening_category: 'Semi-Closed Game' },
    { id: 6, white_player: 'x', black_player: 'Me', result: '0-1', opening_moves: uci('d4 e5 dxe5 Nc6 Nf3'), opening_family: 'Englund Gambit', opening_line: 'Englund Gambit', opening_category: 'Semi-Closed Game' },
]

beforeEach(() => {
    const store: Record<string, string> = { authToken: 't' }
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => { store[k] = v },
        removeItem: (k: string) => { delete store[k] },
    })
    vi.stubGlobal('fetch', vi.fn((url: string) => {
        const body = url.includes('tutorials.json') ? courses
            : url.startsWith('/api/reports/') ? [{ id: 1, report_name: 'Mine', player_name: 'Me' }]
            : url.startsWith('/api/games/') ? games : null
        return Promise.resolve({ ok: true, json: () => Promise.resolve(body) })
    }))
})

function show() {
    render(<MemoryRouter><TutorialIndex /></MemoryRouter>)
}

describe('TutorialIndex recommendations', () => {
    it('groups lines by course, so a big course leaves room for the others', async () => {
        show()
        expect(await screen.findByText('Show 1 more Stafford Gambit line')).toBeInTheDocument()
        // the Caro-Kann gets its own group even though Stafford has more lines
        expect(screen.getAllByText('Caro-Kann Defence').length).toBeGreaterThan(1)
        fireEvent.click(screen.getByText('Show 1 more Stafford Gambit line'))
        expect(screen.getByText('Show fewer')).toBeInTheDocument()
    })

    it('lists the openings you play that no course covers', async () => {
        show()
        expect(await screen.findByText('Your openings with no course yet')).toBeInTheDocument()
        expect(screen.getByText('Englund Gambit')).toBeInTheDocument()
        expect(screen.getByText(/2 games \(1W 1L 0D\)/)).toBeInTheDocument()
        expect(screen.getByRole('link', { name: 'Practise vs Stockfish' }).getAttribute('href')).toContain('moves=d4+e5+dxe5+Nc6')
    })

    it('filters by colour and by category', async () => {
        show()
        await screen.findByText('Your openings with no course yet')
        fireEvent.click(screen.getByRole('button', { name: 'As White' }))
        expect(screen.queryByText('Show 1 more Stafford Gambit line')).not.toBeInTheDocument()
        expect(screen.queryByText('Englund Gambit')).not.toBeInTheDocument()
        expect(screen.getByText('London System')).toBeInTheDocument()       // its card
        fireEvent.click(screen.getByRole('button', { name: 'Both colours' }))
        fireEvent.click(screen.getByRole('button', { name: 'Semi-Open Game' }))
        expect(screen.queryByText('Stafford Gambit')).not.toBeInTheDocument()
        expect(screen.getAllByText('Caro-Kann Defence').length).toBeGreaterThan(0)
    })
})
