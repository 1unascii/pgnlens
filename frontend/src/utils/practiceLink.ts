// A link to the practice board (play Stockfish and the Lichess book) from any position.
// Pass the moves that lead there when you have them (SAN from the start), so the practice
// board can show the move list and step back; the FEN is used when there are no moves.
export interface PracticeFrom {
    moves?: string[]
    fen?: string
    side?: 'white' | 'black'     // your colour; by default the side to move
    title?: string
    elo?: number                 // engine strength; by default your Chess.com rating
}

export function practiceLink({ moves, fen, side, title, elo }: PracticeFrom): string {
    const params = new URLSearchParams()
    if (moves && moves.length > 0) params.set('moves', moves.join(' '))
    if (fen) params.set('fen', fen)
    if (side) params.set('side', side)
    if (title) params.set('title', title)
    if (elo) params.set('elo', String(elo))
    return `/practice/position?${params.toString()}`
}
