import { PIECE_THEMES, pieceThemeName, setPieceTheme } from '../../utils/chessHelpers'
import { usePieceTheme } from '../../utils/usePieceSet'

// A small "Pieces" dropdown beside a board. Changing it changes the set on every board
// (the same choice as on your profile).
function PieceSetMenu({ className = '' }: { className?: string }) {
    const theme = usePieceTheme()
    return (
        <label className={`inline-flex items-center gap-2 text-sm ${className}`}>
            <span className="text-gray-500">♟ Pieces</span>
            <select
                value={theme}
                onChange={event => setPieceTheme(event.target.value)}
                aria-label="Chess set"
                className="border rounded px-2 py-1 bg-white dark:bg-gray-800 cursor-pointer"
            >
                {PIECE_THEMES.map(name => (
                    <option key={name} value={name}>{pieceThemeName(name)}</option>
                ))}
            </select>
        </label>
    )
}

export default PieceSetMenu
