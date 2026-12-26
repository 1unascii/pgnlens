// Shared chess utility functions used across multiple pages

// All piece codes used by react-chessboard for custom piece images
const PIECE_CODES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP']

const DEFAULT_THEME = 'damask'
const THEME_KEY = 'pieceSet'

// Every set in public/piece/. The first three are drawn for PGN Lens
// (scripts/make_piece_sets.py); the rest are open-licence sets, mostly from Lichess.
export const PIECE_THEMES = [
    'artdeco', 'artnouveau', 'gothic',
    'alpha', 'anarcandy', 'caliente', 'california', 'cardinal', 'cburnett', 'celtic', 'chess7',
    'chessnut', 'companion', 'cooke', 'damask', 'disguised', 'dubrovny', 'fantasy', 'firi',
    'fresca', 'gioco', 'governor', 'horsey', 'icpieces', 'kiwen-suwi', 'kosal', 'leipzig',
    'letter', 'maestro', 'merida', 'monarchy', 'mono', 'mpchess', 'papercut', 'pirouetti',
    'pixel', 'reillycraig', 'rhosgfx', 'riohacha', 'shahi-ivory-brown', 'shapes', 'spatial', 'staunty',
    'tatiana', 'totoy', 'xkcd'
]

const THEME_NAMES: Record<string, string> = {
    artdeco: 'Art Deco', artnouveau: 'Art Nouveau', gothic: 'Gothic', cburnett: 'Classic (cburnett)',
    'kiwen-suwi': 'Kiwen Suwi', 'shahi-ivory-brown': 'Shahi Ivory', icpieces: 'IC Pieces', mpchess: 'MP Chess',
    rhosgfx: 'Rhosgfx', reillycraig: 'Reilly Craig', chess7: 'Chess7',
}

export function pieceThemeName(theme: string): string {
    return THEME_NAMES[theme] ?? theme.charAt(0).toUpperCase() + theme.slice(1)
}

// The set you picked on your profile (saved in this browser), or the default
let sessionTheme: string | null = null     // the last pick, in case storage can't keep it

export function getPieceTheme(): string {
    try {
        const saved = localStorage.getItem(THEME_KEY)
        if (saved && PIECE_THEMES.includes(saved)) return saved
    } catch {
        // no storage: use the default
    }
    return sessionTheme && PIECE_THEMES.includes(sessionTheme) ? sessionTheme : DEFAULT_THEME
}

// Boards listen for changes (usePieceSet), so picking a set redraws every board at once
const themeListeners = new Set<() => void>()

export function setPieceTheme(theme: string) {
    try { localStorage.setItem(THEME_KEY, theme) } catch { /* not saved, but still used now */ }
    sessionTheme = theme
    themeListeners.forEach(listener => listener())
}

export function subscribePieceTheme(listener: () => void): () => void {
    themeListeners.add(listener)
    const onStorage = (event: StorageEvent) => { if (event.key === THEME_KEY) listener() }   // another tab
    window.addEventListener('storage', onStorage)
    return () => {
        themeListeners.delete(listener)
        window.removeEventListener('storage', onStorage)
    }
}

export function pieceImage(code: string, theme = getPieceTheme(), extension = theme === 'monarchy' ? 'webp' : 'svg') {
    return `/piece/${theme}/${code}.${extension}`
}

export function fenPieceCode(piece: string) {
    return (piece === piece.toUpperCase() ? 'w' : 'b') + piece.toUpperCase()
}

// Build a custom piece set from image files in /piece/<theme>/
// With no theme given, each piece looks up your chosen set when it draws, so a change on the
// profile shows on every board.
export function makePieceSet(theme?: string, extension?: string) {
    const pieceSet: Record<string, () => React.JSX.Element> = {}
    for (const code of PIECE_CODES) {
        pieceSet[code] = () => (
            <img src={pieceImage(code, theme ?? getPieceTheme(), extension)} alt={code}
                style={{ width: '100%', height: '100%' }} />
        )
    }
    return pieceSet
}


// Compare the current board to starting pieces to figure out what's been captured
// Material on the board in points (pawn 1, knight and bishop 3, rook 5, queen 9), White's minus
// Black's: +2 means White is two pawns' worth ahead. Counted from the board, so a promoted
// pawn counts as the piece it became.
const PIECE_POINTS: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
export function materialAdvantage(fen: string): number {
    let diff = 0
    for (const char of fen.split(' ')[0]) {
        const points = PIECE_POINTS[char.toLowerCase()]
        if (points === undefined) continue
        diff += char === char.toUpperCase() ? points : -points
    }
    return diff
}

export function getCapturedPieces(fen: string) {
    const startingPieces = {
        white: { K: 1, Q: 1, R: 2, B: 2, N: 2, P: 8 },
        black: { k: 1, q: 1, r: 2, b: 2, n: 2, p: 8 },
    }
    const boardPart = fen.split(' ')[0]
    const currentPieces: Record<string, number> = {}
    for (const char of boardPart) {
        if (/[A-Za-z]/.test(char)) {
            currentPieces[char] = (currentPieces[char] || 0) + 1
        }
    }
    const whiteCaptured: string[] = []
    const blackCaptured: string[] = []
    for (const [piece, count] of Object.entries(startingPieces.white)) {
        const missing = count - (currentPieces[piece] || 0)
        for (let i = 0; i < missing; i++) whiteCaptured.push(piece)
    }
    for (const [piece, count] of Object.entries(startingPieces.black)) {
        const missing = count - (currentPieces[piece] || 0)
        for (let i = 0; i < missing; i++) blackCaptured.push(piece)
    }
    return { whiteCaptured, blackCaptured }
}
