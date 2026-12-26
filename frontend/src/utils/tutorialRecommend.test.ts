import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Chess } from 'chess.js'
import { matchCourse, recommend, toPlayerGame, gamesFor, describeLine, moveLabel, courseCategory, uncoveredOpenings } from './tutorialRecommend'
import type { PlayerGame } from './tutorialRecommend'
import { recordLearned, recordPractice, lineKey } from './tutorialProgress'
import type { TutorialCourse } from './tutorialProgress'

const mockStorage: Record<string, string> = {}
beforeEach(() => {
    Object.keys(mockStorage).forEach(key => delete mockStorage[key])
    Object.defineProperty(globalThis, 'localStorage', {
        value: {
            getItem: vi.fn((key: string) => mockStorage[key] ?? null),
            setItem: vi.fn((key: string, value: string) => { mockStorage[key] = value }),
            removeItem: vi.fn(),
        },
        writable: true,
    })
})

function line(id: string, sans: string) {
    return { id, name: id, moves: sans.split(' ').map(s => [s, ''] as [string, string]) }
}

const italian: TutorialCourse = {
    id: 'italian', name: 'Italian Game', side: 'white', about: '',
    lines: [
        line('pianissimo', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3'),
        line('two-knights', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7'),
    ],
}

// A game from SAN moves (stored as UCI, like the API sends them)
function game(id: number, sans: string, side: 'white' | 'black' = 'white', score: PlayerGame['score'] = 'win'): PlayerGame {
    const chess = new Chess()
    const plies = sans.split(' ').map(s => { const m = chess.move(s); return m.from + m.to + (m.promotion ?? '') })
    return { id, side, score, plies }
}

describe('matching games to tutorial lines', () => {
    it('puts a game in the line it follows longest', () => {
        const m = matchCourse(italian, [game(1, 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O')])
        expect(m.games).toBe(1)
        expect(m.lines['two-knights'].games).toBe(1)
        expect(m.lines['two-knights'].followedToEnd).toBe(1)
        expect(m.lines['pianissimo']).toBeUndefined()
    })

    it('ignores games that never reach the opening, or are played from the other side', () => {
        const m = matchCourse(italian, [
            game(1, 'd4 d5 c4'),
            game(2, 'e4 e5 Nf3 Nc6 Bb5'),            // a Ruy Lopez, left before the Italian starts
            game(3, 'e4 e5 Nf3 Nc6 Bc4 Bc5', 'black'),
        ])
        expect(m.games).toBe(0)
    })

    it("doesn't count a different opening as leaving a course whose lines share only 1.d4", () => {
        const qgd: TutorialCourse = {
            id: 'qgd', name: 'QGD', side: 'black', about: '',
            lines: [line('orthodox', 'd4 d5 c4 e6 Nc3 Nf6'), line('catalan', 'd4 Nf6 c4 e6 Nf3 d5')],
        }
        const m = matchCourse(qgd, [
            game(1, 'd4 e5 dxe5', 'black'),          // the Englund: not a QGD at all
            game(2, 'd4 d5 c4 c6', 'black'),         // a Slav
            game(3, 'd4 d5 c4 e6 Nc3 Be7', 'black'), // a QGD, left on move 3
        ])
        expect(m.games).toBe(1)
        expect(m.lines['orthodox'].deviations).toEqual([{ ply: 5, played: 'Be7', expected: 'Nf6', count: 1 }])
    })

    it('records where you left the line on your own move', () => {
        const m = matchCourse(italian, [
            game(1, 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4', 'white', 'loss'),
            game(2, 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bb6', 'white', 'loss'),
        ])
        const p = m.lines['pianissimo']
        expect(p.games).toBe(2)
        expect(p.losses).toBe(2)
        expect(p.deviations).toEqual([{ ply: 6, played: 'b4', expected: 'c3', count: 2 }])
        expect(describeLine(p)).toContain('4.b4 where the line plays 4.c3')
    })

    it("doesn't blame you when the opponent leaves the line", () => {
        const m = matchCourse(italian, [game(1, 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 d6 d4')])
        const p = m.lines['pianissimo']
        expect(p.games).toBe(1)
        expect(p.deviations).toEqual([])
        expect(p.followedToEnd).toBe(0)
    })
})

describe('recommending lines', () => {
    it('puts the lines you leave on your own move first', () => {
        const games = [
            game(1, 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7'),
            game(2, 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7'),
            game(3, 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4', 'white', 'loss'),
        ]
        const recs = recommend([italian], { italian: matchCourse(italian, games) })
        expect(recs.map(r => r.line.id)).toEqual(['pianissimo', 'two-knights'])
    })

    it('sinks lines you have mastered and play cleanly', () => {
        const key = lineKey('italian', 'two-knights')
        recordLearned(key)
        for (let i = 0; i < 4; i++) recordPractice(key, 0)
        const games = [
            game(1, 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7'),
            game(2, 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7'),
            game(3, 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3'),
        ]
        const recs = recommend([italian], { italian: matchCourse(italian, games) })
        expect(recs[0].line.id).toBe('pianissimo')
        expect(recs[0].status).toBe('new')
        expect(recs[1].status).toBe('mastered')
    })
})

describe('report games', () => {
    const g = { id: 7, white_player: 'Bob', black_player: 'Alice', result: '0-1', opening_moves: ['e2e4'] }

    it("finds the player's colour and score (names match without case)", () => {
        expect(toPlayerGame(g, 'alice')).toEqual({ id: 7, side: 'black', score: 'win', plies: ['e2e4'] })
        expect(toPlayerGame(g, 'Bob')?.score).toBe('loss')
        expect(toPlayerGame({ ...g, result: '1/2-1/2' }, 'Bob')?.score).toBe('draw')
        expect(toPlayerGame(g, 'Carol')).toBeNull()
    })

    it('counts a game in two reports once', () => {
        const a = toPlayerGame(g, 'Alice')!
        const data = { reports: [], games: { 1: [a], 2: [a] } }
        expect(gamesFor(data, 'all')).toHaveLength(1)
        expect(gamesFor(data, 2)).toHaveLength(1)
    })

    it('labels moves for White and Black', () => {
        expect(moveLabel(6, 'c3')).toBe('4.c3')
        expect(moveLabel(5, 'Nf6')).toBe('3...Nf6')
    })
})

describe('categories and openings with no course', () => {
    it('puts a course in the category of its first two moves', () => {
        expect(courseCategory(italian)).toBe('Open Game')
        const caro: TutorialCourse = { id: 'caro', name: 'Caro', side: 'black', about: '', lines: [line('a', 'e4 c6 d4 d5')] }
        expect(courseCategory(caro)).toBe('Semi-Open Game')
        const london: TutorialCourse = { id: 'london', name: 'London', side: 'white', about: '', lines: [line('a', 'd4 d5 Bf4')] }
        expect(courseCategory(london)).toBe('Closed Game')
    })

    it('groups the games no course covers by opening and colour', () => {
        const named = (g: PlayerGame, family: string, gameLine: string, category = 'Open Game'): PlayerGame => ({ ...g, family, line: gameLine, category })
        const games = [
            named(game(1, 'e4 e5 Nf3 Nc6 Bc4 Bc5'), 'Italian Game', 'Italian Game: Giuoco Piano'),        // the course covers it
            named(game(2, 'd4 e5 dxe5 Nc6', 'black', 'loss'), 'Englund Gambit', 'Englund Gambit', 'Semi-Closed Game'),
            named(game(3, 'd4 e5 dxe5 Nc6 Nf3 Qe7', 'black', 'win'), 'Englund Gambit', 'Englund Gambit Complex', 'Semi-Closed Game'),
            named(game(4, 'd4 e5 d5', 'black', 'draw'), 'Englund Gambit', 'Englund Gambit', 'Semi-Closed Game'),
            named(game(5, 'e4 e5 Nf3 Nc6 Nc3'), 'Three Knights Opening', 'Three Knights Opening'),
            named(game(6, 'e4'), 'No moves played', ''),                                                      // nothing to teach
        ]
        const open = uncoveredOpenings([italian], games)
        expect(open.map(o => `${o.family}/${o.side}/${o.games}`)).toEqual(['Englund Gambit/black/3', 'Three Knights Opening/white/1'])
        const englund = open[0]
        expect([englund.wins, englund.losses, englund.draws]).toEqual([1, 1, 1])
        expect(englund.commonLine).toBe('Englund Gambit')
        expect(englund.category).toBe('Semi-Closed Game')
        expect(englund.moves).toEqual(['d2d4', 'e7e5'])           // what all three games share
    })
})
