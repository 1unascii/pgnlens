import { PIECE_THEMES, pieceImage, pieceThemeName, setPieceTheme } from '../../utils/chessHelpers'
import { usePieceTheme } from '../../utils/usePieceSet'
import MiniBoard from '../openingnetwork/MiniBoard'

// The pieces shown on each sample: white king, queen and knight on light squares, then black's
const SAMPLE = [['wK', 'light'], ['wQ', 'dark'], ['wN', 'light'], ['bK', 'dark'], ['bQ', 'light'], ['bN', 'dark']]

// A position with every kind of piece out in the open, to show a set off
const PREVIEW_FEN = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 1'

// Choose the chess set used on every board. Saved in this browser; the dropdown beside any
// board changes the same setting.
function PieceSetPicker() {
    const chosen = usePieceTheme()
    const choose = setPieceTheme

    return (
        <section className="mt-8">
            <h2 className="text-lg font-semibold mb-1">Chess set</h2>
            <p className="text-sm text-gray-500 mb-3">
                Used on every board. You can also change it from the ♟ Pieces menu beside any board.
            </p>
            <div className="mb-4" data-testid="set-preview">
                <MiniBoard fen={PREVIEW_FEN} size={360} pieceTheme={chosen} />
                <p className="mt-1 font-semibold">{pieceThemeName(chosen)}</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {PIECE_THEMES.map(theme => (
                    <button
                        key={theme}
                        type="button"
                        onClick={() => choose(theme)}
                        aria-pressed={theme === chosen}
                        className={`rounded border-2 p-2 text-left transition-shadow hover:shadow-md ${
                            theme === chosen ? 'border-green-500' : 'border-gray-300 dark:border-gray-600'}`}
                    >
                        <div className="flex">
                            {SAMPLE.map(([code, square]) => (
                                <div key={code} className={`w-1/6 aspect-square ${square === 'light' ? 'bg-[#f0d9b5]' : 'bg-[#b58863]'}`}>
                                    <img src={pieceImage(code, theme)} alt="" className="w-full h-full" loading="lazy" />
                                </div>
                            ))}
                        </div>
                        <p className="text-sm mt-1">{pieceThemeName(theme)}</p>
                    </button>
                ))}
            </div>
        </section>
    )
}

export default PieceSetPicker
