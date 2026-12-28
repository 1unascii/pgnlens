import { useState, type CSSProperties } from 'react'
import { Chess, type Square } from 'chess.js'

type Drop = (args: { sourceSquare: string, targetSquare: string | null }) => boolean

// Tap a piece, then tap where it goes: how most people move on a phone, where dragging a
// piece fights with scrolling. Works with the mouse too. Pass the board's own drop handler,
// so a tapped move goes through exactly the same checks as a dragged one.
//
//     const tap = useTapToMove(fen, onDrop, yourTurn)
//     <Chessboard options={{ ..., onSquareClick: tap.onSquareClick,
//                            squareStyles: { ...yourStyles, ...tap.squareStyles } }} />
export function useTapToMove(fen: string | null | undefined, onDrop: Drop, enabled = true) {
    const [picked, setPicked] = useState<{ fen: string, square: string } | null>(null)
    // A pick only counts in the position it was made in, so it clears itself after any move
    const selected = enabled && picked && picked.fen === fen ? picked.square : null

    let targets: string[] = []
    if (selected && fen) {
        try {
            targets = new Chess(fen).moves({ square: selected as Square, verbose: true }).map(m => m.to)
        } catch {
            targets = []
        }
    }

    function canPick(square: string): boolean {
        if (!fen || !enabled) return false
        try {
            const chess = new Chess(fen)
            const piece = chess.get(square as Square)
            return !!piece && piece.color === chess.turn()
        } catch {
            return false
        }
    }

    function onSquareClick({ square }: { square: string }) {
        if (!fen || !enabled) return
        if (selected && targets.includes(square)) {
            setPicked(null)
            onDrop({ sourceSquare: selected, targetSquare: square })
            return
        }
        if (square !== selected && canPick(square)) setPicked({ fen, square })
        else setPicked(null)       // tapping the piece again, or an empty square, lets go
    }

    const squareStyles: Record<string, CSSProperties> = {}
    if (selected) {
        squareStyles[selected] = { backgroundColor: 'rgba(20, 85, 30, 0.5)' }
        const chess = fen ? new Chess(fen) : null
        for (const t of targets) {
            const occupied = !!chess?.get(t as Square)
            squareStyles[t] = occupied
                ? { background: 'radial-gradient(transparent 0%, transparent 79%, rgba(20, 85, 0, 0.35) 80%)' }
                : { background: 'radial-gradient(rgba(20, 85, 30, 0.45) 22%, transparent 23%)' }
        }
    }

    return { onSquareClick, squareStyles, selected }
}
