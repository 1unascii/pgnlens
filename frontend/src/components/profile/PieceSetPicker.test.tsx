import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import PieceSetPicker from './PieceSetPicker'
import { getPieceTheme, pieceImage, setPieceTheme } from '../../utils/chessHelpers'
import PieceSetMenu from '../shared/PieceSetMenu'

let saved: Record<string, string>

beforeEach(() => {
    saved = {}
    setPieceTheme('damask')     // the choice lives on between tests; start each from the default
    saved = {}
    Object.defineProperty(globalThis, 'localStorage', {
        value: {
            getItem: vi.fn((key: string) => saved[key] ?? null),
            setItem: vi.fn((key: string, value: string) => { saved[key] = value }),
            removeItem: vi.fn(),
        },
        writable: true,
    })
})

describe('PieceSetPicker', () => {
    it('lists the new sets and marks the current one', () => {
        render(<PieceSetPicker />)
        for (const name of ['Art Deco', 'Art Nouveau', 'Gothic']) {
            expect(screen.getByRole('button', { name })).toBeInTheDocument()
        }
        expect(screen.getByRole('button', { name: 'Damask' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('saves the choice and every board uses it', () => {
        render(<PieceSetPicker />)
        fireEvent.click(screen.getByRole('button', { name: 'Gothic' }))
        expect(saved.pieceSet).toBe('gothic')
        expect(getPieceTheme()).toBe('gothic')
        expect(pieceImage('wK')).toBe('/piece/gothic/wK.svg')
        expect(screen.getByRole('button', { name: 'Gothic' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('ignores a saved set that no longer exists', () => {
        saved.pieceSet = 'nope'
        expect(getPieceTheme()).toBe('damask')
    })

    it('shows the chosen set on a preview board', () => {
        render(<PieceSetPicker />)
        fireEvent.click(screen.getByRole('button', { name: 'Art Deco' }))
        const preview = screen.getByTestId('set-preview')
        const pieces = within(preview).getAllByRole('img')
        expect(pieces.length).toBe(32)
        expect(pieces.every(img => img.getAttribute('src')!.startsWith('/piece/artdeco/'))).toBe(true)
        expect(within(preview).getByText('Art Deco')).toBeInTheDocument()
    })

    it('the menu beside a board changes the same set', () => {
        render(<><PieceSetPicker /><PieceSetMenu /></>)
        fireEvent.change(screen.getByLabelText('Chess set'), { target: { value: 'artnouveau' } })
        expect(saved.pieceSet).toBe('artnouveau')
        expect(screen.getByRole('button', { name: 'Art Nouveau' })).toHaveAttribute('aria-pressed', 'true')
        expect(within(screen.getByTestId('set-preview')).getAllByRole('img')[0].getAttribute('src')).toContain('/piece/artnouveau/')
    })
})
