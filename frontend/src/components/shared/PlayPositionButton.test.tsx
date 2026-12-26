import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PlayPositionButton from './PlayPositionButton'

function storage(values: Record<string, string>) {
    return {
        getItem: vi.fn((key: string) => values[key] ?? null),
        setItem: vi.fn(), removeItem: vi.fn(),
    }
}

function show() {
    render(<MemoryRouter><PlayPositionButton from={{ fen: 'f', title: 'T' }} /></MemoryRouter>)
}

beforeEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(globalThis, 'sessionStorage', { value: storage({}), writable: true })
})

describe('PlayPositionButton', () => {
    it('defaults to your Chess.com rating', async () => {
        Object.defineProperty(globalThis, 'localStorage', { value: storage({ chesscomUsername: 'me' }), writable: true })
        global.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ ratings: { rapid: 1650 } }) })
        show()
        expect(await screen.findByRole('option', { name: 'Your ELO (1650)' })).toBeInTheDocument()
        const link = screen.getByRole('link', { name: /Play this position vs Stockfish/ })
        expect(link.getAttribute('href')).not.toContain('elo=')
    })

    it('puts a picked strength in the link', () => {
        Object.defineProperty(globalThis, 'localStorage', { value: storage({}), writable: true })
        show()
        expect(screen.getByRole('option', { name: 'Default (~1800)' })).toBeInTheDocument()
        fireEvent.change(screen.getByLabelText('Stockfish strength'), { target: { value: '1200' } })
        expect(screen.getByRole('link', { name: /Play this position/ }).getAttribute('href')).toContain('elo=1200')
    })
})
