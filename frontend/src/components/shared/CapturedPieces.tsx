import { fenPieceCode, pieceImage, getCapturedPieces, materialAdvantage } from '../../utils/chessHelpers'
import { usePieceTheme } from '../../utils/usePieceSet'

interface CapturedPieceListProps {
    pieces: string[]     // FEN letters of the pieces taken, e.g. ['p', 'p', 'n']
    advantage?: number   // the taker's material lead in points; shown as "+2" when ahead
}

// A row of taken pieces in your piece set, with the material lead after them
export function CapturedPieceList({ pieces, advantage = 0 }: CapturedPieceListProps) {
    const chosenTheme = usePieceTheme()
    return (
        <div className="flex items-center gap-1">
            {pieces.map((piece, i) => (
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
    )
}

interface CapturedPiecesProps {
    fen: string
    side: 'white' | 'black'   // whose captures: the pieces this side has taken
}

// The pieces one side has taken in a position, as above and below the board in a game.
// Counted from the pieces on the board, so a promoted pawn counts as the piece it became.
function CapturedPieces({ fen, side }: CapturedPiecesProps) {
    const { whiteCaptured, blackCaptured } = getCapturedPieces(fen)
    const lead = materialAdvantage(fen) * (side === 'white' ? 1 : -1)
    return <CapturedPieceList pieces={side === 'white' ? blackCaptured : whiteCaptured} advantage={lead} />
}

export default CapturedPieces
