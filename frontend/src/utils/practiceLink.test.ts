import { describe, it, expect } from 'vitest'
import { practiceLink } from './practiceLink'

describe('practiceLink', () => {
    it('puts the moves, FEN, side and title in the URL', () => {
        const url = new URL(practiceLink({ moves: ['e4', 'e5', 'Nf3'], fen: 'x y', side: 'black', title: 'A vs B' }), 'http://x')
        expect(url.pathname).toBe('/practice/position')
        expect(url.searchParams.get('moves')).toBe('e4 e5 Nf3')
        expect(url.searchParams.get('fen')).toBe('x y')
        expect(url.searchParams.get('side')).toBe('black')
        expect(url.searchParams.get('title')).toBe('A vs B')
    })

    it('leaves out what it is not given', () => {
        expect(practiceLink({ fen: 'f' })).toBe('/practice/position?fen=f')
    })

    it('adds the engine strength when one is picked', () => {
        expect(practiceLink({ fen: 'f', elo: 1500 })).toBe('/practice/position?fen=f&elo=1500')
    })
})
