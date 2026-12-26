import { fenPieceCode, pieceImage } from '../../utils/chessHelpers'

interface PlayerBarProps {
    name: string | undefined
    elo: number | null | undefined
    capturedPieces: string[] // pieces captured BY this player (opponent's missing pieces)
}

// Displays player name, elo rating, and captured pieces. Used above and below the board.
function PlayerBar({ name, elo, capturedPieces }: PlayerBarProps) {
    return (
        <div className="flex items-center gap-2 py-1">
            <div className="w-10" /> {/* spacer to align with eval bar */}
            <span className="font-semibold">{name}</span>
            {elo && <span className="text-sm text-gray-500">({elo})</span>}
            <div className="flex items-center gap-1">
                {capturedPieces.map((piece, i) => (
                    <img key={i} src={pieceImage(fenPieceCode(piece))} alt={fenPieceCode(piece)}
                        width={18} height={18} draggable={false} />
                ))}
            </div>
        </div>
    )
}

export default PlayerBar