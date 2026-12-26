import { useEffect, useRef, useState } from 'react'
import { parseScore } from '../openingview/useLiveEval'
import { positionKey, storeEval } from '../../utils/evalCache'

export const TOP_MOVES = 3
export const TOP_MOVES_DEPTH = 16

export interface TopLine {
    uci: string            // the move
    pv: string[]           // the line Stockfish expects after it, starting with the move
    cp: number             // eval for White after it, in centipawns (mate = ±10000)
    depth: number
}

// Lines already worked out to full depth this session, by position
const finished = new Map<string, TopLine[]>()

// One line of "info ... multipv 2 score cp 31 ... pv e2e4 e7e5" output, or null
export function parseLine(line: string, whiteToMove: boolean): { rank: number, line: TopLine } | null {
    if (!line.startsWith('info') || !line.includes(' pv ')) return null
    const cp = parseScore(line, whiteToMove)
    const depth = Number(line.match(/\bdepth (\d+)/)?.[1])
    const rank = Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1)
    const pv = line.split(' pv ')[1].trim().split(/\s+/)
    if (cp === null || !depth || pv.length === 0) return null
    return { rank, line: { uci: pv[0], pv, cp, depth } }
}

// Stockfish's best TOP_MOVES moves in a position, best first, filling in as it searches.
// Its own engine, separate from any other on the page. A new position stops the last search
// and throws its output away.
export function useTopMoves(fen: string | null): TopLine[] {
    const [lines, setLines] = useState<TopLine[]>([])
    const worker = useRef<Worker | null>(null)
    const searching = useRef(false)
    const pending = useRef<string | null>(null)
    const current = useRef<string | null>(null)
    const found = useRef<TopLine[]>([])

    function start(position: string) {
        const engine = worker.current
        if (!engine) return
        pending.current = null
        const done = finished.get(positionKey(position))
        if (done) {
            current.current = null
            setLines(done)
            return
        }
        current.current = position
        found.current = []
        setLines([])
        searching.current = true
        engine.postMessage(`position fen ${position}`)
        engine.postMessage(`go depth ${TOP_MOVES_DEPTH}`)
    }

    useEffect(() => {
        const engine = new Worker(`${import.meta.env.BASE_URL}stockfish/stockfish.js`)
        worker.current = engine
        engine.postMessage('uci')
        engine.postMessage(`setoption name MultiPV value ${TOP_MOVES}`)
        engine.onmessage = (event: MessageEvent<string>) => {
            const text = String(event.data)
            if (text.startsWith('bestmove')) {
                searching.current = false
                const position = current.current
                if (position && !pending.current && found.current.length > 0) {
                    finished.set(positionKey(position), found.current)
                    storeEval(position, found.current[0].cp, TOP_MOVES_DEPTH)
                }
                if (pending.current) start(pending.current)
                return
            }
            const position = current.current
            if (pending.current || !position) return
            const parsed = parseLine(text, position.split(' ')[1] === 'w')
            if (!parsed || parsed.rank > TOP_MOVES) return
            // Each depth sends lines 1, 2, 3 in turn; each replaces its own slot, so the list
            // never empties while the next depth comes in
            const next = [...found.current]
            next[parsed.rank - 1] = parsed.line
            found.current = next.filter(Boolean)
            setLines(found.current)
        }
        return () => {
            engine.terminate()
            worker.current = null
            searching.current = false
            current.current = null
        }
    }, [])

    useEffect(() => {
        if (!fen || !worker.current) return
        if (searching.current) {
            pending.current = fen
            worker.current.postMessage('stop')
        } else {
            start(fen)
        }
    }, [fen])

    return lines
}
