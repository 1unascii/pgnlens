// Stockfish evals remembered by position, so a position is only worked out once: switch from
// a game to the practice board (or come back tomorrow) and the evals it already has are
// used straight away. Kept in this browser (localStorage), newest last, at most LIMIT.
//
// Positions are keyed by the first four FEN fields (pieces, side to move, castling, en
// passant): the move counters don't change the eval, so the same position reached in two
// games, or in a game and a tutorial, shares one entry.

const KEY = 'evalCache'
const LIMIT = 5000

export interface CachedEval { cp: number, depth: number }   // centipawns for White; mate = ±10000

let cache: Map<string, CachedEval> | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null

export function positionKey(fen: string): string {
    return fen.split(' ').slice(0, 4).join(' ')
}

function load(): Map<string, CachedEval> {
    if (cache) return cache
    cache = new Map()
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) || '[]')
        if (Array.isArray(saved)) {
            for (const entry of saved) {
                if (Array.isArray(entry) && entry.length === 3) cache.set(entry[0], { cp: entry[1], depth: entry[2] })
            }
        }
    } catch {
        // nothing saved, or no storage: start empty
    }
    return cache
}

function saveSoon() {
    if (saveTimer) return
    saveTimer = setTimeout(() => {
        saveTimer = null
        try {
            const entries = [...load()].map(([key, { cp, depth }]) => [key, cp, depth])
            localStorage.setItem(KEY, JSON.stringify(entries))
        } catch {
            // storage full or missing: the evals still last until the page closes
        }
    }, 500)
}

export function cachedEval(fen: string): CachedEval | null {
    return load().get(positionKey(fen)) ?? null
}

// Keep an eval unless a deeper one is already known
export function storeEval(fen: string, cp: number, depth: number) {
    const known = load()
    const key = positionKey(fen)
    const old = known.get(key)
    if (old && old.depth > depth) return
    if (old && old.depth === depth && old.cp === cp) return
    known.delete(key)                 // re-adding moves it to the newest end
    known.set(key, { cp, depth })
    while (known.size > LIMIT) known.delete(known.keys().next().value as string)
    saveSoon()
}

export function clearEvalCache() {
    cache = new Map()
    try { localStorage.removeItem(KEY) } catch { /* nothing to clear */ }
}
