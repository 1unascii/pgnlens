import { fenPieceCode, pieceImage } from '../../utils/chessHelpers'
import { usePieceTheme } from '../../utils/usePieceSet'

// Tiny read-only board drawn straight from a FEN.
// The network page can show dozens of positions at once, so this is
// a plain CSS grid with piece images instead of a full react-chessboard.

interface MiniBoardProps {
    fen: string
    size?: number | string     // px, or a CSS width such as '100%' (the board stays square)
    pieceTheme?: string
    flipped?: boolean          // Black at the bottom
}

function MiniBoard({ fen, size = 96, pieceTheme, flipped = false }: MiniBoardProps) {
    const chosenTheme = usePieceTheme()
    // Expand the FEN board field into 64 squares, a8 first
    const squares: (string | null)[] = []
    for (const rank of fen.split(' ')[0].split('/')) {
        for (const char of rank) {
            if (/\d/.test(char)) {
                for (let i = 0; i < Number(char); i++) squares.push(null)
            } else {
                squares.push(char)
            }
        }
    }

    // Turned round for Black: h1 first. The square colours are the same either way up.
    if (flipped) squares.reverse()

    return (
        <div
            data-testid="mini-board"
            style={{
                width: size,
                aspectRatio: '1',
                display: 'grid',
                gridTemplateColumns: 'repeat(8, 1fr)',
                gridTemplateRows: 'repeat(8, 1fr)',
            }}
        >
            {squares.map((piece, index) => {
                const isDark = (Math.floor(index / 8) + index) % 2 === 1
                // FEN uses uppercase for White: 'N' -> 'wN', 'n' -> 'bN'
                const code = piece
                    ? fenPieceCode(piece)
                    : null
                return (
                    <div key={index} style={{ backgroundColor: isDark ? '#999' : '#ddd' }}>
                        {code && (
                            <img
                                src={pieceImage(code, pieceTheme ?? chosenTheme)}
                                alt={code}
                                style={{ width: '100%', height: '100%' }}
                                draggable={false}
                            />
                        )}
                    </div>
                )
            })}
        </div>
    )
}

export default MiniBoard
