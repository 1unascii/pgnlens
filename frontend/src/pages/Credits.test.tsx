import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { existsSync, readdirSync, readFileSync } from 'fs'
import { resolve } from 'path'
import Credits from './Credits'
import { PIECE_CREDITS } from '../utils/pieceCredits'
import { PIECE_THEMES } from '../utils/chessHelpers'

const OURS = ['artdeco', 'artnouveau', 'gothic', 'damask']
const PUBLIC = resolve(__dirname, '../../public')

describe('Credits', () => {
    it('credits every piece set that isn\'t ours, and only sets we have', () => {
        expect(PIECE_CREDITS.map(c => c.set).sort()).toEqual(PIECE_THEMES.filter(t => !OURS.includes(t)).sort())
    })

    it('every set on offer is in public/piece, and nothing else is', () => {
        expect(readdirSync(resolve(PUBLIC, 'piece')).sort()).toEqual([...PIECE_THEMES].sort())
    })

    it('the build copies Stockfish\'s license next to the engine', () => {
        const script = readFileSync(resolve(__dirname, '../../scripts/copy-stockfish.mjs'), 'utf-8')
        expect(script).toContain("'Copying.txt'")
        expect(existsSync(resolve(__dirname, '../../node_modules/stockfish/Copying.txt'))).toBe(true)
        const pkg = JSON.parse(readFileSync(resolve(__dirname, '../../package.json'), 'utf-8'))
        expect(pkg.scripts.prebuild).toContain('copy-stockfish')
    })

    it('shows Stockfish\'s license and source', () => {
        render(<MemoryRouter><Credits /></MemoryRouter>)
        expect(screen.getByRole('link', { name: 'github.com/official-stockfish/Stockfish' })).toBeInTheDocument()
        expect(screen.getByText('Shahi Ivory')).toBeInTheDocument()
    })
})
