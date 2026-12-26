import { useEffect, useState } from 'react'

// Screens at least this wide put the side panel beside the board (Tailwind's lg)
export const WIDE_SCREEN = 1024
const PAGE_PADDING = 40        // the page's padding on both sides, with a little room to spare
const EVAL_BAR = 48            // the eval bar and the gap beside it
const SMALLEST = 240

interface BoardSpace {
    evalBar?: boolean          // an eval bar stands beside the board
    sidePanel?: number         // on wide screens, the width the panel beside the board needs
}

export function boardSizeFor(screenWidth: number, max: number, { evalBar = false, sidePanel = 0 }: BoardSpace = {}): number {
    let room = screenWidth - PAGE_PADDING - (evalBar ? EVAL_BAR : 0)
    if (screenWidth >= WIDE_SCREEN) room -= sidePanel
    return Math.max(SMALLEST, Math.min(max, Math.floor(room)))
}

// The board's size in px: as big as it's meant to be (max) when there's room, smaller on a
// narrow screen (a phone gets a board the width of the screen, with the panels below it).
// Follows the window as it's resized or the phone is turned.
export function useBoardSize(max: number, space: BoardSpace = {}): number {
    const [screenWidth, setScreenWidth] = useState(() => window.innerWidth)
    useEffect(() => {
        const onResize = () => setScreenWidth(window.innerWidth)
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
    }, [])
    return boardSizeFor(screenWidth, max, space)
}
