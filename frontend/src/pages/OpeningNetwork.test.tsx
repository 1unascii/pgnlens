import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import OpeningNetwork from './OpeningNetwork'
import { buildNeighbors, filterByOutcome, limitNeighbors, outcomeBadge } from '../utils/openingNetwork'
import type { NetworkNodeData, NetworkSummary, ThemeLink, ThemeRelative } from '../utils/openingNetwork'

function summary(key: string, label: string, extra: Partial<NetworkSummary> = {}): NetworkSummary {
    return {
        key,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        label,
        named: true,
        eco: '',
        moves: '',
        ...extra,
    }
}

function nodeData(node: NetworkSummary, extra: Partial<NetworkNodeData> = {}): NetworkNodeData {
    return {
        node: { ...node, names: [node.label] },
        lineage: [],
        parents: [],
        children: [],
        siblings: [],
        transpositions: { other_routes_here: [], children_that_transpose: [] },
        themes: [],
        ...extra,
    }
}

const start = summary('start', 'Starting Position')
const e4 = summary('e4', "King's Pawn Game", { move: 'e4', eco: 'B00', moves: '1. e4' })
const d4 = summary('d4', "Queen's Pawn Game", { move: 'd4', eco: 'A40', moves: '1. d4' })
const e5 = summary('e5', 'Open Game', { move: 'e5', moves: '1. e4 e5' })

function relative(key: string, label: string, outcome: ThemeRelative['outcome'], via: string, regain: number | null = null): ThemeRelative {
    return {
        ...summary(key, label),
        side: 'white', family: 'white d-pawn, lost on d4', via, san: via,
        captured_by: 'exd4', outcome, regain_plies: regain, same_via: via === 'c3', curated: false,
    }
}

const danish = relative('danish', 'Danish Gambit', 'gambit', 'c3')
const advance = relative('advance', 'Scotch Gambit, Advance Variation', 'temporary', 'e5', 4)

const pawnFamily: ThemeLink = {
    theme: 'pawn_gambit', label: 'Same pawn given up', description: '', source: 'auto',
    family: 'white d-pawn, lost on d4', at: e4, inherited: false, side: 'white', via: 'c3', san: 'c3',
    captured_by: 'cxd4', outcome: 'gambit', regain_plies: null,
    subgroups: [
        { via: 'c3', same_as_this: true, members: [danish], total: 1 },
        { via: 'e5', same_as_this: false, members: [advance], total: 1 },
    ],
    related: [danish, advance], related_total: 2,
}

const responses: Record<string, NetworkNodeData> = {
    start: nodeData(start, { children: [e4, d4] }),
    e4: nodeData(e4, { children: [e5], siblings: [d4], themes: [pawnFamily] }),
}

beforeEach(() => {
    vi.restoreAllMocks()
    global.fetch = vi.fn((url: string) => {
        const fen = new URL(url, 'http://test').searchParams.get('fen')
        // Thumbnails all share one FEN in this fake data, so pick by call order
        const data = fen ? responses.e4 : responses.start
        return Promise.resolve({ ok: true, json: () => Promise.resolve(data) })
    }) as unknown as typeof fetch
})

describe('OpeningNetwork page', () => {

    it('starts with only the starting position', async () => {
        render(<MemoryRouter><OpeningNetwork /></MemoryRouter>)
        expect(await screen.findByText('Starting Position')).toBeInTheDocument()
        expect(screen.queryByText("King's Pawn Game")).not.toBeInTheDocument()
        expect(screen.getAllByTestId('mini-board')).toHaveLength(1)
    })

    it('opens a branch on click and closes it on a second click', async () => {
        render(<MemoryRouter><OpeningNetwork /></MemoryRouter>)
        fireEvent.click(await screen.findByText('Starting Position'))
        expect(await screen.findByText("King's Pawn Game")).toBeInTheDocument()
        expect(screen.getByText("Queen's Pawn Game")).toBeInTheDocument()

        fireEvent.click(screen.getByText("King's Pawn Game"))
        expect(await screen.findByText('Open Game')).toBeInTheDocument()

        fireEvent.click(screen.getAllByRole('button', { name: /Starting Position/ })[0])
        await waitFor(() => expect(screen.queryByText("King's Pawn Game")).not.toBeInTheDocument())
    })

    it('shows outcome badges and filters theme thumbnails', async () => {
        render(<MemoryRouter><OpeningNetwork /></MemoryRouter>)
        fireEvent.click(await screen.findByText('Starting Position'))
        fireEvent.click(await screen.findByText("King's Pawn Game"))
        expect(await screen.findByText('Danish Gambit')).toBeInTheDocument()
        expect(screen.getByText('temporary · 4 plies')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Gambits' }))
        expect(screen.getByText('Danish Gambit')).toBeInTheDocument()
        expect(screen.queryByText('Scotch Gambit, Advance Variation')).not.toBeInTheDocument()
        // Children are never filtered
        expect(screen.getByText('Open Game')).toBeInTheDocument()
    })

    it('shows the legend', async () => {
        render(<MemoryRouter><OpeningNetwork /></MemoryRouter>)
        expect(screen.getByText('Same idea / same sacrifice')).toBeInTheDocument()
        expect(screen.getByText('Transposition (same position, other move order)')).toBeInTheDocument()
    })
})

describe('buildNeighbors', () => {

    it('lists each position once under its strongest relation', () => {
        const data = nodeData(e4, {
            children: [e5],
            siblings: [d4, e5],
            transpositions: {
                other_routes_here: [],
                children_that_transpose: [{ ...e5, also_reached_from: [d4] }],
            },
        })
        const neighbors = buildNeighbors(data)
        expect(neighbors.map(n => [n.summary.key, n.relation])).toEqual([
            ['e5', 'child'],
            ['d4', 'transposition'],
        ])
    })

    it('puts named children before unnamed ones', () => {
        const unnamed = summary('x', 'Something, 2. Nf3', { named: false, move: 'Nf3' })
        const data = nodeData(e4, { children: [unnamed, e5] })
        expect(buildNeighbors(data)[0].summary.key).toBe('e5')
    })
})

describe('limitNeighbors', () => {

    it('hides extras behind +N more but keeps the open node', () => {
        const children = Array.from({ length: 15 }, (_, i) =>
            ({ summary: summary(`c${i}`, `Child ${i}`), relation: 'child' as const, detail: '' }))
        const { visible, hidden } = limitNeighbors(children, false, 'c14')
        expect(visible).toHaveLength(11)
        expect(hidden).toBe(4)
        expect(visible.some(n => n.summary.key === 'c14')).toBe(true)
        expect(limitNeighbors(children, true, null).hidden).toBe(0)
    })
})

describe('outcomes', () => {

    it('builds theme neighbors from sub-groups with their outcome', () => {
        const neighbors = buildNeighbors(nodeData(e4, { themes: [pawnFamily] }))
        expect(neighbors.map(n => [n.summary.key, n.outcome])).toEqual([
            ['danish', 'gambit'],
            ['advance', 'temporary'],
        ])
        expect(filterByOutcome(neighbors, 'temporary').map(n => n.summary.key)).toEqual(['advance'])
    })

    it('formats badges', () => {
        expect(outcomeBadge('temporary', 2)).toBe('temporary · 2 plies')
        expect(outcomeBadge('tactic')).toBe('tactic')
        expect(outcomeBadge(null)).toBe('')
    })
})
