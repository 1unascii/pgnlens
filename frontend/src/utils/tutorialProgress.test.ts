import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { Chess } from 'chess.js'
import {
    recordLearned, recordPractice, statusOf, dueLines, isLearnerMove, lineKey, loadProgress, INTERVAL_DAYS, nextToTrain,
} from './tutorialProgress'
import type { TutorialCourse } from './tutorialProgress'

// Mock localStorage since the threads pool doesn't provide it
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

const DAY = 24 * 60 * 60 * 1000
const NOW = 1_800_000_000_000
const KEY = lineKey('italian', 'giuoco-pianissimo')

describe('spaced repetition', () => {
    it('a line nobody has touched is new', () => {
        expect(statusOf(loadProgress()[KEY], NOW)).toBe('new')
    })

    it('learning a line makes it due for practice straight away', () => {
        recordLearned(KEY, NOW)
        expect(statusOf(loadProgress()[KEY], NOW)).toBe('due')
    })

    it('clean runs push the next review further out', () => {
        recordLearned(KEY, NOW)
        expect(recordPractice(KEY, 0, NOW).due).toBe(NOW + INTERVAL_DAYS[0] * DAY)
        expect(recordPractice(KEY, 0, NOW).due).toBe(NOW + INTERVAL_DAYS[1] * DAY)
        expect(recordPractice(KEY, 0, NOW).due).toBe(NOW + INTERVAL_DAYS[2] * DAY)
    })

    it('a mistake sends the line back to tomorrow', () => {
        recordLearned(KEY, NOW)
        recordPractice(KEY, 0, NOW)
        recordPractice(KEY, 0, NOW)
        const p = recordPractice(KEY, 2, NOW)
        expect(p.level).toBe(0)
        expect(p.due).toBe(NOW + DAY)
    })

    it('stops at the longest interval', () => {
        recordLearned(KEY, NOW)
        for (let i = 0; i < 20; i++) recordPractice(KEY, 0, NOW)
        expect(loadProgress()[KEY].level).toBe(INTERVAL_DAYS.length - 1)
    })

    it('a line reviewed a week or more apart counts as mastered', () => {
        recordLearned(KEY, NOW)
        for (let i = 0; i < 4; i++) recordPractice(KEY, 0, NOW)
        expect(statusOf(loadProgress()[KEY], NOW)).toBe('mastered')
    })

    it('lists only due lines, oldest first', () => {
        const courses = [{
            id: 'c', name: 'C', side: 'white', about: '',
            lines: [{ id: 'a', name: 'A', moves: [] }, { id: 'b', name: 'B', moves: [] }, { id: 'n', name: 'N', moves: [] }],
        }] as TutorialCourse[]
        recordLearned(lineKey('c', 'b'), NOW - 2 * DAY)
        recordLearned(lineKey('c', 'a'), NOW - DAY)
        expect(dueLines(courses, NOW).map(d => d.line.id)).toEqual(['b', 'a'])
    })
})

describe('training feed', () => {
    const courses = [{
        id: 'c', name: 'C', side: 'white', about: '',
        lines: [{ id: 'a', name: 'A', moves: [] }, { id: 'b', name: 'B', moves: [] }],
    }] as TutorialCourse[]

    it('starts with the first new line, to learn', () => {
        expect(nextToTrain(courses, NOW)).toMatchObject({ line: { id: 'a' }, mode: 'learn' })
    })

    it('a due line comes before a new one, to practise', () => {
        recordLearned(lineKey('c', 'b'), NOW - DAY)
        expect(nextToTrain(courses, NOW)).toMatchObject({ line: { id: 'b' }, mode: 'practice' })
    })

    it('after practising, moves on to the next new line', () => {
        recordLearned(lineKey('c', 'a'), NOW)
        recordPractice(lineKey('c', 'a'), 0, NOW)
        expect(nextToTrain(courses, NOW)).toMatchObject({ line: { id: 'b' }, mode: 'learn' })
    })

    it('nothing left when every line is learned and none is due', () => {
        for (const id of ['a', 'b']) {
            recordLearned(lineKey('c', id), NOW)
            recordPractice(lineKey('c', id), 0, NOW)
        }
        expect(nextToTrain(courses, NOW)).toBeNull()
    })
})

describe('isLearnerMove', () => {
    it('White plays the even moves, Black the odd ones', () => {
        expect(isLearnerMove(0, 'white')).toBe(true)
        expect(isLearnerMove(1, 'white')).toBe(false)
        expect(isLearnerMove(1, 'black')).toBe(true)
    })
})

describe('tutorials.json', () => {
    const data = JSON.parse(readFileSync(resolve(__dirname, '../../public/data/tutorials.json'), 'utf-8'))
    const courses = data.courses as TutorialCourse[]

    for (const course of courses) {
        for (const line of course.lines) {
            it(`${course.name}: ${line.name} is all legal moves and ends on the learner's move`, () => {
                const chess = new Chess()
                for (const [san] of line.moves) expect(() => chess.move(san)).not.toThrow()
                expect(isLearnerMove(line.moves.length - 1, course.side)).toBe(true)
            })
        }
    }

    it('course and line ids are unique', () => {
        const courseIds = courses.map(c => c.id)
        expect(new Set(courseIds).size).toBe(courseIds.length)
        for (const c of courses) {
            const lineIds = c.lines.map(l => l.id)
            expect(new Set(lineIds).size).toBe(lineIds.length)
        }
    })

    // Two lines that reach the same position (by any move order) must teach the same move there
    for (const course of courses) {
        it(`${course.name} teaches one move per position`, () => {
            const taught = new Map<string, string>()
            const clashes: string[] = []
            for (const line of course.lines) {
                const chess = new Chess()
                line.moves.forEach(([san], i) => {
                    if (isLearnerMove(i, course.side)) {
                        const pos = chess.fen().split(' ').slice(0, 4).join(' ')
                        const before = taught.get(pos)
                        if (before === undefined) taught.set(pos, `${san} (${line.id})`)
                        else if (before.split(' ')[0] !== san) clashes.push(`${before} vs ${san} (${line.id})`)
                    }
                    chess.move(san)
                })
            }
            expect(clashes).toEqual([])
        })
    }
})
