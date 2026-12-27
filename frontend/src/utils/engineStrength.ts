// The practice engine's strength. The slider is a rating; each Stockfish search depth (1-20)
// is labelled with a rough rating, and ratings in between mix the two nearest depths
// (depthForMove). With a Chess.com username saved (it's remembered when you make a report
// from Chess.com), the slider starts at your rating.

export const ELO_LABELS: Record<number, number> = {
    1: 400, 2: 600, 3: 800, 4: 1000, 5: 1100, 6: 1200,
    7: 1400, 8: 1500, 9: 1600, 10: 1800, 11: 1900, 12: 2000,
    13: 2200, 14: 2300, 15: 2400, 16: 2500, 17: 2600, 18: 2700,
    19: 2800, 20: 2900,
}

export const DEFAULT_DEPTH = 10
export const DEFAULT_ELO = ELO_LABELS[DEFAULT_DEPTH]
export const MIN_ELO = ELO_LABELS[1]
export const MAX_ELO = ELO_LABELS[20]

// The depth to search for one move at a rating between two labels: a mix of the depths on
// either side, so 693 plays depth 2 (600) about half the time and depth 3 (800) the rest,
// and averages out near 693 instead of rounding to 600.
export function depthForMove(elo: number, random: () => number = Math.random): number {
    const depths = Object.keys(ELO_LABELS).map(Number).sort((a, b) => a - b)
    if (elo <= ELO_LABELS[depths[0]]) return depths[0]
    for (let i = 1; i < depths.length; i++) {
        const low = ELO_LABELS[depths[i - 1]], high = ELO_LABELS[depths[i]]
        if (elo <= high) return random() < (elo - low) / (high - low) ? depths[i] : depths[i - 1]
    }
    return depths[depths.length - 1]
}

// The depth whose label is closest to a rating (the lower one on a tie)
export function depthForElo(elo: number): number {
    let best = 1
    for (const [depth, label] of Object.entries(ELO_LABELS)) {
        if (Math.abs(label - elo) < Math.abs(ELO_LABELS[best] - elo)) best = Number(depth)
    }
    return best
}

export interface MyRating { username: string, timeClass: string, rating: number }

// Practice games are slow, so rapid first, then the others
const PREFERRED = ['rapid', 'blitz', 'bullet', 'daily']
const USERNAME_KEY = 'chesscomUsername'
const CACHE_KEY = 'chesscomRating'

export function pickRating(username: string, ratings: Record<string, number>): MyRating | null {
    for (const timeClass of PREFERRED) {
        if (ratings[timeClass]) return { username, timeClass, rating: ratings[timeClass] }
    }
    return null
}

// Your Chess.com rating, or null with no username saved (or Chess.com unreachable).
// Fetched once per browser session.
export async function loadMyRating(): Promise<MyRating | null> {
    try {
        const username = localStorage.getItem(USERNAME_KEY)?.trim()
        if (!username) return null
        try {
            const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null') as MyRating | null
            if (cached && cached.username.toLowerCase() === username.toLowerCase()) return cached
        } catch {
            // a bad cache entry: fetch again
        }
        const response = await fetch(`/api/chesscom-rating/?username=${encodeURIComponent(username)}`)
        if (!response.ok) return null
        const data = await response.json()
        const mine = pickRating(username, data.ratings || {})
        if (mine) sessionStorage.setItem(CACHE_KEY, JSON.stringify(mine))
        return mine
    } catch {
        return null   // no storage, Chess.com unreachable, or a bad answer: keep the default
    }
}
