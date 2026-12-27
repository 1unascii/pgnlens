import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Chess } from 'chess.js'
import { matchCourse, matchAll, recommend, toPlayerGame, gamesFor, describeLine, moveLabel, courseCategory } from './tutorialRecommend'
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

    it('puts a line you lost above one you only played more often', () => {
        const games = [
            ...[1, 2, 3, 4].map(id => game(id, 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7')),       // four clean wins
            game(5, 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3', 'white', 'loss'),               // followed, but lost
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

describe('categories and when a game is in a course', () => {
    it('puts a course in the category of its first two moves', () => {
        expect(courseCategory(italian)).toBe('Open Game')
        const caro: TutorialCourse = { id: 'caro', name: 'Caro', side: 'black', about: '', lines: [line('a', 'e4 c6 d4 d5')] }
        expect(courseCategory(caro)).toBe('Semi-Open Game')
        const london: TutorialCourse = { id: 'london', name: 'London', side: 'white', about: '', lines: [line('a', 'd4 d5 Bf4')] }
        expect(courseCategory(london)).toBe('Closed Game')
    })

    it("doesn't count a game in a course that stops short of its opening line", () => {
        const scotch: TutorialCourse = { id: 'scotch', name: 'Scotch', side: 'white', about: '', lines: [line('main', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nxd4 Qxd4'), line('d6', 'e4 e5 Nf3 Nc6 d4 d6 dxe5')] }
        const gambit: PlayerGame = {
            ...game(1, 'e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6', 'white', 'loss'),
            family: 'Scotch Game', line: 'Scotch Game: Scotch Gambit, Two Knights Variation', variation: 'Scotch Game: Scotch Gambit', openingPly: 7,
        }
        expect(matchCourse(scotch, [gambit]).games).toBe(0)                    // 4.Bc4 isn't a Scotch Game gone wrong
        const leftEarly: PlayerGame = { ...game(2, 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Nxc6'), variation: 'Scotch Game: Classical Variation', openingPly: 8 }
        expect(matchCourse(scotch, [leftEarly]).games).toBe(1)                 // named on Black's 4...Bc5, inside the course: counted
    })

    it('counts a game named inside the course even when it leaves before your second move', () => {
        const englund: TutorialCourse = { id: 'englund', name: 'Englund', side: 'black', about: '', lines: [line('main', 'd4 e5 dxe5 Nc6 Nf3 Qe7'), line('c3', 'd4 e5 c3 exd4 cxd4 d5')] }
        // 2.Nc3 isn't in the course, but the game was already the Englund Gambit after 1...e5
        const nc3: PlayerGame = { ...game(1, 'd4 e5 Nc3 exd4', 'black'), variation: 'Englund Gambit', openingPly: 2 }
        expect(matchCourse(englund, [nc3]).games).toBe(1)
        // 1.d4 d5 2.c4 isn't a London gone wrong: its opening (the Queen's Gambit) is named after it left
        const london: TutorialCourse = { id: 'london', name: 'London', side: 'white', about: '', lines: [line('main', 'd4 d5 Bf4 Nf6 e3'), line('kid', 'd4 Nf6 Bf4 g6 e3')] }
        const qg: PlayerGame = { ...game(2, 'd4 d5 c4 e6'), variation: "Queen's Gambit Declined", openingPly: 4 }
        expect(matchCourse(london, [qg]).games).toBe(0)
        // A name as broad as "King's Pawn Game" doesn't count: 1.e4 e5 2.a3 isn't an Italian gone wrong
        const a3: PlayerGame = { ...game(3, 'e4 e5 a3 Nf6'), variation: "King's Pawn Game", openingPly: 1 }
        expect(matchCourse(italian, [a3]).games).toBe(0)
    })

    it('counts a game in the course that fits it best, and ties in the one you play more', () => {
        const scotch: TutorialCourse = { id: 'scotch', name: 'Scotch', side: 'white', about: '', lines: [line('main', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nxd4 Qxd4'), line('d6', 'e4 e5 Nf3 Nc6 d4 d6 dxe5')] }
        const gambit: TutorialCourse = { id: 'gambit', name: 'Scotch Gambit', side: 'white', about: '', lines: [line('main', 'e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6 e5'), line('d6', 'e4 e5 Nf3 Nc6 d4 d6 dxe5')] }
        const games = [
            { ...game(1, 'e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6 e5'), variation: 'Scotch Game: Scotch Gambit', openingPly: 7 },
            { ...game(2, 'e4 e5 Nf3 Nc6 d4 exd4 Bc4 Bc5'), variation: 'Scotch Game: Scotch Gambit', openingPly: 7 },
            { ...game(3, 'e4 e5 Nf3 Nc6 d4 d6 Bc4'), variation: 'Scotch: 3...d6', openingPly: 6 },   // both courses fit it to move 6
        ]
        const m = matchAll([scotch, gambit], games)
        expect(m.gambit.games).toBe(3)          // the tie goes to the course you play (two gambit games)
        expect(m.scotch.games).toBe(0)
        // With only the Scotch Game course, the 3...d6 game is still a Scotch Game game
        expect(matchAll([scotch], games).scotch.games).toBe(1)
    })
})
