import { Chess } from 'chess.js'

// Tutorial courses (public/data/tutorials.json) and the learner's progress through them.
//
// Progress is kept in localStorage, one entry per line, and drives spaced repetition:
// a line played from memory with no mistakes moves up a level and comes back later
// (1, 3, 7, 14, 30, then 60 days); any mistake drops it back to level 0 (tomorrow).

export type Side = 'white' | 'black'

// One move of a line: its SAN and the explanation shown with it ('' for none)
export type TutorialMove = [string, string]

export interface TutorialLine {
    id: string
    name: string
    moves: TutorialMove[]
}

export interface TutorialCourse {
    id: string
    name: string
    side: Side
    about: string
    lines: TutorialLine[]
}

export interface LineProgress {
    learned: boolean       // Learn mode finished at least once
    level: number          // index into INTERVAL_DAYS; -1 = not practised yet
    due: number            // when it's next due for practice (ms since epoch)
    lastMistakes: number
    practised: number      // times played in Practice mode
}

export type LineStatus = 'new' | 'due' | 'learning' | 'mastered'

export const INTERVAL_DAYS = [1, 3, 7, 14, 30, 60]
const DAY_MS = 24 * 60 * 60 * 1000
const STORAGE_KEY = 'tutorialProgress'

export function lineKey(courseId: string, lineId: string): string {
    return `${courseId}/${lineId}`
}

export function loadProgress(): Record<string, LineProgress> {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    } catch {
        return {}
    }
}

function saveProgress(all: Record<string, LineProgress>) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
}

// Learn mode finished: the line is ready to practise straight away
export function recordLearned(key: string, now = Date.now()): LineProgress {
    const all = loadProgress()
    const p = all[key] ?? { learned: false, level: -1, due: now, lastMistakes: 0, practised: 0 }
    p.learned = true
    if (p.level < 0) p.due = now
    all[key] = p
    saveProgress(all)
    return p
}

// Practice mode finished: up a level with no mistakes, back to the start with any
export function recordPractice(key: string, mistakes: number, now = Date.now()): LineProgress {
    const all = loadProgress()
    const p = all[key] ?? { learned: true, level: -1, due: now, lastMistakes: 0, practised: 0 }
    p.level = mistakes === 0 ? Math.min(p.level + 1, INTERVAL_DAYS.length - 1) : 0
    p.due = now + INTERVAL_DAYS[p.level] * DAY_MS
    p.lastMistakes = mistakes
    p.practised += 1
    all[key] = p
    saveProgress(all)
    return p
}

export function statusOf(p: LineProgress | undefined, now = Date.now()): LineStatus {
    if (!p || (!p.learned && p.level < 0)) return 'new'
    if (p.due <= now) return 'due'
    if (p.level >= 3) return 'mastered'      // a week or more between reviews
    return 'learning'
}

// Every learned line that's due, oldest first
export function dueLines(courses: TutorialCourse[], now = Date.now()): { course: TutorialCourse, line: TutorialLine }[] {
    const all = loadProgress()
    const due: { course: TutorialCourse, line: TutorialLine, at: number }[] = []
    for (const course of courses) {
        for (const line of course.lines) {
            const p = all[lineKey(course.id, line.id)]
            if (p && statusOf(p, now) === 'due') due.push({ course, line, at: p.due })
        }
    }
    due.sort((a, b) => a.at - b.at)
    return due.map(({ course, line }) => ({ course, line }))
}

// Training: what to play next. Due lines come first (practised, oldest first), then the
// first line not learned yet (learned). null when every line is learned and none is due.
export function nextToTrain(courses: TutorialCourse[], now = Date.now()): { course: TutorialCourse, line: TutorialLine, mode: 'learn' | 'practice' } | null {
    const due = dueLines(courses, now)[0]
    if (due) return { ...due, mode: 'practice' }
    const all = loadProgress()
    for (const course of courses) {
        for (const line of course.lines) {
            if (statusOf(all[lineKey(course.id, line.id)], now) === 'new') return { course, line, mode: 'learn' }
        }
    }
    return null
}

// When the soonest line comes due (ms since epoch), or null if nothing is learned yet
export function soonestDue(courses: TutorialCourse[]): number | null {
    const all = loadProgress()
    let soonest: number | null = null
    for (const course of courses) {
        for (const line of course.lines) {
            const p = all[lineKey(course.id, line.id)]
            if (p && statusOf(p) !== 'new' && (soonest === null || p.due < soonest)) soonest = p.due
        }
    }
    return soonest
}

export function daysUntil(due: number, now = Date.now()): number {
    return Math.max(0, Math.round((due - now) / DAY_MS))
}

// Is it the learner's move at this index? (index 0 = White's first move)
export function isLearnerMove(index: number, side: Side): boolean {
    return (index % 2 === 0) === (side === 'white')
}

// The position at the end of a line (shown on each course's card)
export function finalFen(line: TutorialLine): string {
    const chess = new Chess()
    for (const [san] of line.moves) chess.move(san)
    return chess.fen()
}

let cached: Promise<TutorialCourse[]> | null = null

export function loadCourses(): Promise<TutorialCourse[]> {
    if (!cached) {
        cached = fetch('/data/tutorials.json', { cache: 'no-cache' })   // ask the server each time: courses change with each deploy
            .then(r => r.json())
            .then(d => d.courses as TutorialCourse[])
            .catch(e => { cached = null; throw e })
    }
    return cached
}
