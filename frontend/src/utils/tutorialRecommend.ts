import { Chess } from 'chess.js'
import { loadProgress, statusOf, lineKey, isLearnerMove } from './tutorialProgress'
import type { TutorialCourse, TutorialLine, Side, LineStatus } from './tutorialProgress'

// Recommends tutorials from the games in the player's reports.
//
// Each game is matched move by move against the lines of every course played from the
// player's side. A game belongs to a course when it follows the moves all the course's
// lines share (e.g. 1.e4 e5 2.Nf3 Nc6 3.Bc4 for the Italian), and to the line it follows
// longest. Where it leaves that line matters most: on the player's own move it's a
// mistake against the book ("you played 4.Bb5, the line is 4.c3"); on the opponent's
// move the line simply stopped applying.

// One game from a report, reduced to what matching needs
export interface PlayerGame {
    id: number
    side: Side                 // the colour the report's player had
    score: 'win' | 'loss' | 'draw' | null   // null for unfinished games
    plies: string[]            // the first moves, as UCI (e2e4, e7e5, ...)
}

// The player left the book on their own move
export interface Deviation {
    ply: number                // 0 = White's first move
    played: string             // SAN
    expected: string           // SAN
    count: number
}

export interface LineMatch {
    games: number
    wins: number
    losses: number
    draws: number
    deviations: Deviation[]    // most frequent first
    followedToEnd: number      // games that played the whole line
}

export interface CourseMatch {
    games: number
    wins: number
    losses: number
    draws: number
    lines: Record<string, LineMatch>   // by line id; only lines your games reached
}

export interface Recommendation {
    course: TutorialCourse
    line: TutorialLine
    match: LineMatch
    status: LineStatus
    score: number
    reason: string
}

// "4.c3" / "4...Nf6"
export function moveLabel(ply: number, san: string): string {
    const n = Math.floor(ply / 2) + 1
    return ply % 2 === 0 ? `${n}.${san}` : `${n}...${san}`
}

function toUci(line: TutorialLine): string[] {
    const chess = new Chess()
    return line.moves.map(([san]) => {
        const m = chess.move(san)
        return m.from + m.to + (m.promotion ?? '')
    })
}

const uciCache = new WeakMap<TutorialLine, string[]>()
function lineUci(line: TutorialLine): string[] {
    let u = uciCache.get(line)
    if (!u) { u = toUci(line); uciCache.set(line, u) }
    return u
}

function commonPrefix(a: string[], b: string[]): number {
    let i = 0
    while (i < a.length && i < b.length && a[i] === b[i]) i++
    return i
}

// The moves every line of a course starts with
function trunkLength(course: TutorialCourse): number {
    const lines = course.lines.map(lineUci)
    let n = lines[0]?.length ?? 0
    for (const l of lines.slice(1)) n = Math.min(n, commonPrefix(lines[0], l))
    return n
}

// The SAN of a game's move at `ply`, given that the game followed `line` up to it
function sanAt(line: TutorialLine, ply: number, uci: string): string {
    const chess = new Chess()
    for (let i = 0; i < ply; i++) chess.move(line.moves[i][0])
    try {
        return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
    } catch {
        return uci
    }
}

function emptyLine(): LineMatch {
    return { games: 0, wins: 0, losses: 0, draws: 0, deviations: [], followedToEnd: 0 }
}

export function matchCourse(course: TutorialCourse, games: PlayerGame[]): CourseMatch {
    const result: CourseMatch = { games: 0, wins: 0, losses: 0, draws: 0, lines: {} }
    const lines = course.lines.map(l => ({ line: l, uci: lineUci(l) }))
    // A game is in the course once it follows the shared moves and your first two moves
    // are the course's (otherwise you were playing a different opening, not leaving this one):
    // 1.d4 e5 isn't a Queen's Gambit Declined gone wrong
    const entry = Math.max(trunkLength(course), course.side === 'white' ? 3 : 4)
    if (lines.length === 0) return result

    for (const game of games) {
        if (game.side !== course.side) continue

        // The line the game followed longest (the first, i.e. most common, on a tie)
        let best = lines[0], bestLen = -1
        for (const l of lines) {
            const n = commonPrefix(game.plies, l.uci)
            if (n > bestLen) { best = l; bestLen = n }
        }
        if (bestLen < Math.min(entry, best.uci.length)) continue

        result.games++
        const m = result.lines[best.line.id] ??= emptyLine()
        m.games++
        if (game.score === 'win') { m.wins++; result.wins++ }
        if (game.score === 'loss') { m.losses++; result.losses++ }
        if (game.score === 'draw') { m.draws++; result.draws++ }

        if (bestLen >= best.uci.length) {
            m.followedToEnd++
        } else if (bestLen < game.plies.length && isLearnerMove(bestLen, course.side)) {
            const played = sanAt(best.line, bestLen, game.plies[bestLen])
            const expected = best.line.moves[bestLen][0]
            const d = m.deviations.find(x => x.ply === bestLen && x.played === played)
            if (d) d.count++
            else m.deviations.push({ ply: bestLen, played, expected, count: 1 })
        }
    }
    for (const m of Object.values(result.lines)) m.deviations.sort((a, b) => b.count - a.count || a.ply - b.ply)
    return result
}

export function matchAll(courses: TutorialCourse[], games: PlayerGame[]): Record<string, CourseMatch> {
    const out: Record<string, CourseMatch> = {}
    for (const c of courses) out[c.id] = matchCourse(c, games)
    return out
}

export function mistakeCount(m: LineMatch): number {
    return m.deviations.reduce((s, d) => s + d.count, 0)
}

// One line of text on how a line went in your games
export function describeLine(m: LineMatch): string {
    const parts = [`In ${m.games} of your games (${m.wins}W ${m.losses}L ${m.draws}D)`]
    const top = m.deviations[0]
    if (top) {
        const times = mistakeCount(m)
        parts.push(`you left the line ${times}× — most often ${moveLabel(top.ply, top.played)} where the line plays ${moveLabel(top.ply, top.expected)}`)
    } else if (m.followedToEnd > 0) {
        parts.push(`you played it to the end ${m.followedToEnd}×`)
    }
    return parts.join(' · ')
}

// The lines most worth your time: ones you leave on your own move, then ones you lose,
// then ones you simply meet a lot. Lines you've mastered and play cleanly sink.
export function recommend(courses: TutorialCourse[], matches: Record<string, CourseMatch>, now = Date.now()): Recommendation[] {
    const progress = loadProgress()
    const recs: Recommendation[] = []
    for (const course of courses) {
        const cm = matches[course.id]
        if (!cm) continue
        for (const line of course.lines) {
            const m = cm.lines[line.id]
            if (!m || m.games === 0) continue
            const status = statusOf(progress[lineKey(course.id, line.id)], now)
            const mistakes = mistakeCount(m)
            let score = mistakes * 3 + m.losses * 2 + m.games
            if (status === 'new') score *= 1.5
            else if (status === 'due') score *= 1.3
            else if (status === 'mastered' && mistakes === 0) score *= 0.3
            recs.push({ course, line, match: m, status, score, reason: describeLine(m) })
        }
    }
    recs.sort((a, b) => b.score - a.score)
    return recs
}

// --- Loading the player's games from their reports ---

interface ReportSummary { id: number, report_name: string, player_name: string }
interface OpeningGame { id: number, white_player: string, black_player: string, result: string, opening_moves: string[] }

export function toPlayerGame(g: OpeningGame, playerName: string): PlayerGame | null {
    const me = playerName.trim().toLowerCase()
    const side: Side | null = g.white_player.trim().toLowerCase() === me ? 'white'
        : g.black_player.trim().toLowerCase() === me ? 'black' : null
    if (!side) return null
    let score: PlayerGame['score'] = null
    if (g.result === '1/2-1/2') score = 'draw'
    else if (g.result === '1-0') score = side === 'white' ? 'win' : 'loss'
    else if (g.result === '0-1') score = side === 'black' ? 'win' : 'loss'
    return { id: g.id, side, score, plies: g.opening_moves ?? [] }
}

export interface ReportGames {
    reports: ReportSummary[]
    games: Record<number, PlayerGame[]>   // by report id
}

// null when not logged in. Cached for the session; pass refresh to fetch again.
let cachedGames: Promise<ReportGames | null> | null = null

export function loadReportGames(refresh = false): Promise<ReportGames | null> {
    const token = localStorage.getItem('authToken')
    if (!token) return Promise.resolve(null)
    if (cachedGames && !refresh) return cachedGames
    const headers = { Authorization: `Token ${token}` }
    cachedGames = fetch('/api/reports/', { headers })
        .then(r => (r.ok ? r.json() : null))
        .then(async (data): Promise<ReportGames | null> => {
            if (!Array.isArray(data)) return null
            const reports: ReportSummary[] = data.map((r: ReportSummary) => ({ id: r.id, report_name: r.report_name, player_name: r.player_name }))
            const games: Record<number, PlayerGame[]> = {}
            await Promise.all(reports.map(async rep => {
                const res = await fetch(`/api/games/?report=${rep.id}&opening=1`, { headers })
                const list: OpeningGame[] = res.ok ? await res.json() : []
                games[rep.id] = list.map(g => toPlayerGame(g, rep.player_name)).filter((g): g is PlayerGame => g !== null)
            }))
            return { reports, games }
        })
        .catch(() => { cachedGames = null; return null })
    return cachedGames
}

// The games of one report, or of all of them (a game in two reports counts once)
export function gamesFor(data: ReportGames, reportId: number | 'all'): PlayerGame[] {
    if (reportId !== 'all') return data.games[reportId] ?? []
    const seen = new Set<string>()
    const out: PlayerGame[] = []
    for (const list of Object.values(data.games)) {
        for (const g of list) {
            const k = `${g.id}/${g.side}`
            if (!seen.has(k)) { seen.add(k); out.push(g) }
        }
    }
    return out
}

const REPORT_KEY = 'tutorialReport'
export function chosenReport(): number | 'all' {
    const v = localStorage.getItem(REPORT_KEY)
    return v && v !== 'all' ? Number(v) : 'all'
}
export function chooseReport(id: number | 'all') {
    localStorage.setItem(REPORT_KEY, String(id))
}
