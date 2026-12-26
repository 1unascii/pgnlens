import { useMemo, useSyncExternalStore } from 'react'
import { getPieceTheme, makePieceSet, subscribePieceTheme } from './chessHelpers'

// The chess set you picked; the component redraws when you pick another
export function usePieceTheme(): string {
    return useSyncExternalStore(subscribePieceTheme, getPieceTheme)
}

// Pieces for react-chessboard in the chosen set (a new object when the set changes, so the
// board redraws)
export function usePieceSet() {
    const theme = usePieceTheme()
    return useMemo(() => makePieceSet(theme), [theme])
}
