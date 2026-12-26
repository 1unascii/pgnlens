import { fenPieceCode, pieceImage } from '../../utils/chessHelpers'
import { usePieceTheme } from '../../utils/usePieceSet'

interface PlayerBarProps {
    name: string | undefined
    elo: number | null | undefined
    capturedPieces: string[] // pieces captured BY this player (opponent's missing pieces)
    advantage?: number       // this player's material lead in points; shown as "+2" when ahead
}

// Displays player name, elo rating, and captured pieces. Used above and below the board.
function PlayerBar({ name, elo, capturedPieces, advantage = 0 }: PlayerBarProps) {
    const chosenTheme = usePieceTheme()
    return (
        <div className="flex items-center gap-2 py-1">
            <div className="w-10" /> {/* spacer to align with eval bar */}
            <span className="font-semibold">{name}</span>
            {elo && <span className="text-sm text-gray-500">({elo})</span>}
            <div className="flex items-center gap-1">
                {capturedPieces.map((piece, i) => (
                    <img key={i} src={pieceImage(fenPieceCode(piece), chosenTheme)} alt={fenPieceCode(piece)}
                        width={18} height={18} draggable={false} />
                ))}
                {advantage > 0 && (
                    <span className="text-sm font-semibold text-gray-600 dark:text-gray-300 ml-1"
                          title={`Up ${advantage} point${advantage === 1 ? '' : 's'} of material`}>
                        +{advantage}
                    </span>
                )}
            </div>
        </div>
    )
}

export default PlayerBar