import { Chess } from 'chess.js'
import { pieceImage } from '../../utils/chessHelpers'
import { usePieceTheme } from '../../utils/usePieceSet'
import type { TopLine } from './useTopMoves'

interface TopMovesProps {
    fen: string
    lines: TopLine[]
    onPlay: (uci: string) => void            // play the move on the board (explore it)
    onHover: (uci: string | null) => void    // show its arrow
    exploring: string[]                      // SAN of the moves explored so far, from the game
    exploringFrom: string                    // e.g. "14... Nf6", where the exploring started
    onBackToGame: () => void
}

const PV_SHOWN = 6        // plies of each line shown after the move

function formatEval(cp: number): string {
    if (cp >= 10000) return '+M'
    if (cp <= -10000) return '−M'
    return `${cp >= 0 ? '+' : '−'}${(Math.abs(cp) / 100).toFixed(2)}`
}

// A line in SAN with move numbers, e.g. "15. Bxf6 gxf6 16. Qg4+"
function lineInSan(fen: string, pv: string[]): { san: string, piece: string, text: string } | null {
    try {
        const chess = new Chess(fen)
        let text = ''
        let first: { san: string, piece: string } | null = null
        for (const uci of pv.slice(0, PV_SHOWN + 1)) {
            const white = chess.turn() === 'w'
            const number = chess.moveNumber()
            const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined })
            if (!first) first = { san: move.san, piece: move.color + move.piece.toUpperCase() }
            else text += (white ? `${number}. ` : text === '' ? `${number}... ` : '') + move.san + ' '
        }
        return first ? { ...first, text: text.trim() } : null
    } catch {
        return null     // a line from a search we've moved on from
    }
}

// Stockfish's top moves in the position on the board. Click a move (or its piece) to play it
// and keep exploring from there; "Back to game" returns to the game's move.
function TopMoves({ fen, lines, onPlay, onHover, exploring, exploringFrom, onBackToGame }: TopMovesProps) {
    const theme = usePieceTheme()
    const chess = new Chess(fen)
    const over = chess.isGameOver()

    return (
        <div className="bg-gray-800 rounded p-3 text-sm">
            <div className="flex items-baseline justify-between mb-2">
                <span className="font-semibold">Top moves</span>
                {lines[0] && <span className="text-xs text-gray-400">depth {lines[0].depth}</span>}
            </div>

            {exploring.length > 0 && (
                <div className="mb-2 rounded bg-blue-900/40 px-2 py-1 text-xs flex items-center gap-2">
                    <span className="flex-1 min-w-0 truncate" title={exploring.join(' ')}>
                        Exploring from {exploringFrom}: {exploring.join(' ')}
                    </span>
                    <button onClick={onBackToGame} className="underline whitespace-nowrap">↩ Back to game</button>
                </div>
            )}

            {over ? (
                <p className="text-gray-400">{chess.isCheckmate() ? 'Checkmate.' : 'The game is over here.'}</p>
            ) : lines.length === 0 ? (
                <p className="text-gray-400">Thinking…</p>
            ) : (
                <ol className="flex flex-col gap-1">
                    {lines.map((line, i) => {
                        const shown = lineInSan(fen, line.pv)
                        if (!shown) return null
                        return (
                            <li key={line.uci}>
                                <button
                                    onClick={() => onPlay(line.uci)}
                                    onMouseEnter={() => onHover(line.uci)}
                                    onMouseLeave={() => onHover(null)}
                                    className="w-full flex items-center gap-2 rounded px-1 py-1 text-left hover:bg-gray-700"
                                    title={`Play ${shown.san}`}
                                >
                                    <img src={pieceImage(shown.piece, theme)} alt={shown.piece}
                                         className="w-7 h-7 shrink-0 rounded bg-gray-600/60" />
                                    <span className={`font-semibold w-14 shrink-0 ${i === 0 ? 'text-green-400' : ''}`}>{shown.san}</span>
                                    <span className="font-mono w-14 shrink-0 text-right">{formatEval(line.cp)}</span>
                                    <span className="text-xs text-gray-400 truncate">{shown.text}</span>
                                </button>
                            </li>
                        )
                    })}
                </ol>
            )}
        </div>
    )
}

export default TopMoves
