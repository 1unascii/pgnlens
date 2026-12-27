import { CapturedPieceList } from '../shared/CapturedPieces'

interface PlayerBarProps {
    name: string | undefined
    elo: number | null | undefined
    capturedPieces: string[] // pieces captured BY this player (opponent's missing pieces)
    advantage?: number       // this player's material lead in points; shown as "+2" when ahead
}

// Displays player name, elo rating, and captured pieces. Used above and below the board.
function PlayerBar({ name, elo, capturedPieces, advantage = 0 }: PlayerBarProps) {
    return (
        <div className="flex items-center gap-2 py-1">
            <div className="w-10" /> {/* spacer to align with eval bar */}
            <span className="font-semibold">{name}</span>
            {elo && <span className="text-sm text-gray-500">({elo})</span>}
            <CapturedPieceList pieces={capturedPieces} advantage={advantage} />
        </div>
    )
}

export default PlayerBar