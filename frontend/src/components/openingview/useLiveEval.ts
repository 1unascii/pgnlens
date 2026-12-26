import { useEffect, useRef, useState } from 'react'
import { cachedEval, storeEval } from '../../utils/evalCache'

export const EVAL_DEPTH = 14
const MATE = 10000

// Turn one line of Stockfish output into an eval for White, in centipawns (mate = ±10000).
// Stockfish scores from the side to move's point of view, so Black's scores are flipped.
export function parseScore(line: string, whiteToMove: boolean): number | null {
    const match = line.match(/\bscore (cp|mate) (-?\d+)/)
    if (!line.startsWith('info') || !match) return null
    const value = Number(match[2])
    let score: number
    if (match[1] === 'cp') score = value
    else score = value > 0 ? MATE : -MATE    // mate 0: the side to move is checkmated
    return whiteToMove ? score : -score
}

export interface LiveEval {
    centipawns: number | null                      // the position on the board, for the eval bar
    evalOf: (fen: string) => number | null         // any position's eval if known, for the graph
}

// Shallow searches aren't worth remembering
const STORE_FROM_DEPTH = 10

// The eval of a position, worked out by its own Stockfish so it never gets in the way of
// the computer's moves. Off (and no engine running) unless enabled. Each new position
// stops the last search first, and the old search's output is thrown away. Positions already
// in the eval cache (from an analysed game, or worked out before) aren't searched again.
export function useLiveEval(fen: string, enabled: boolean): LiveEval {
    const [centipawns, setCentipawns] = useState<number | null>(null)
    const [evals, setEvals] = useState<Record<string, number>>({})
    const worker = useRef<Worker | null>(null)
    const searching = useRef(false)      // a search is running (it ends with "bestmove")
    const pending = useRef<string | null>(null)   // the position to search once it stops
    const current = useRef<string | null>(null)   // the position being searched now

    useEffect(() => {
        if (!enabled) return
        const engine = new Worker(`${import.meta.env.BASE_URL}stockfish/stockfish.js`)
        worker.current = engine
        engine.postMessage('uci')
        engine.onmessage = (event: MessageEvent<string>) => {
            const line = String(event.data)
            if (line.startsWith('bestmove')) {
                searching.current = false
                if (pending.current) start(pending.current)
                return
            }
            if (pending.current || !current.current) return   // output of a search we've moved on from
            const position = current.current
            const score = parseScore(line, position.split(' ')[1] === 'w')
            if (score !== null) {
                setCentipawns(score)
                setEvals(known => ({ ...known, [position]: score }))   // deeper lines replace shallower
                const depth = Number(line.match(/\bdepth (\d+)/)?.[1])
                if (depth >= STORE_FROM_DEPTH) storeEval(position, score, depth)
            }
        }
        return () => {
            engine.terminate()
            worker.current = null
            searching.current = false
            current.current = null
        }
    }, [enabled])

    function start(position: string) {
        const engine = worker.current
        if (!engine) return
        pending.current = null
        current.current = position
        searching.current = true
        engine.postMessage(`position fen ${position}`)
        engine.postMessage(`go depth ${EVAL_DEPTH}`)
    }

    // Known well enough already: no search (and the last one, if running, is dropped)
    const known = enabled ? cachedEval(fen) : null
    const knownEnough = known !== null && known.depth >= EVAL_DEPTH

    useEffect(() => {
        if (!enabled || !worker.current) return
        if (knownEnough) {
            if (searching.current) {
                pending.current = null
                current.current = null
                worker.current.postMessage('stop')
            }
            return
        }
        if (searching.current) {
            pending.current = fen
            worker.current.postMessage('stop')
        } else {
            start(fen)
        }
    }, [fen, enabled, knownEnough])

    if (!enabled) return { centipawns: null, evalOf: () => null }
    return {
        centipawns: knownEnough ? known.cp : centipawns,
        evalOf: (position: string) => evals[position] ?? cachedEval(position)?.cp ?? null,
    }
}

// The rows EvalGraph draws (one per move number, White's then Black's), from the positions
// after each move (positions[0] is the start) and a lookup of the evals known for them
export function graphMoves(positions: string[], evalOfPosition: (fen: string) => number | null) {
    const rows: { white_move: string, white_eval: number | null, black_move: string, black_eval: number | null }[] = []
    const evalOf = (i: number) => (i < positions.length ? evalOfPosition(positions[i]) : null)
    let i = 1
    if (positions.length > 1 && positions[0].split(' ')[1] === 'b') {   // Black moves first (a position from a FEN)
        rows.push({ white_move: '', white_eval: null, black_move: 'x', black_eval: evalOf(1) })
        i = 2
    }
    for (; i < positions.length; i += 2) {
        rows.push({
            white_move: 'x', white_eval: evalOf(i),
            black_move: i + 1 < positions.length ? 'x' : '', black_eval: evalOf(i + 1),
        })
    }
    return rows
}

// Whether an eval bar is shown, remembered in this browser under the given key
export function useEvalBarSetting(key: string): [boolean, () => void] {
    const [on, setOn] = useState(() => {
        try { return localStorage.getItem(key) === 'on' } catch { return false }
    })
    function toggle() {
        setOn(!on)
        try { localStorage.setItem(key, on ? 'off' : 'on') } catch { /* not saved */ }
    }
    return [on, toggle]
}
