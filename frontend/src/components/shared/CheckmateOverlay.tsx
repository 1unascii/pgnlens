// "Checkmate" text positioned over the mated king's square on the board
function CheckmateOverlay({ square, orientation, boardPx = 768 }: { square: string, orientation: 'white' | 'black', boardPx?: number }) {
    const squareSize = boardPx / 8
    const file = square.charCodeAt(0) - 97
    const rank = parseInt(square[1]) - 1
    const x = orientation === 'white' ? file * squareSize + squareSize / 2 : (7 - file) * squareSize + squareSize / 2
    const y = orientation === 'white' ? (7 - rank) * squareSize + squareSize / 2 : rank * squareSize + squareSize / 2
    return (
        <div style={{ position: 'absolute', left: x, top: y, transform: 'translate(-50%, -50%)', zIndex: 10, pointerEvents: 'none' }}>
            <span style={{
                fontFamily: "'UnifrakturMaguntia', cursive", fontSize: '3rem', color: 'white',
                whiteSpace: 'nowrap', textShadow: '2px 2px 4px rgba(0,0,0,0.7)',
                // The blackletter font joins "ck" into one glyph that reads as "ct". Turning ligatures off
                // isn't enough (it's a required ligature, which browsers always apply), so a zero-width
                // non-joiner (U+200C) sits between the c and the k: no font joins letters across it.
                fontVariantLigatures: 'none', fontFeatureSettings: '"liga" 0, "clig" 0, "dlig" 0, "hlig" 0, "rlig" 0, "calt" 0',
                animation: 'textFadeOut 3s ease-out forwards',
            }}>
                {'Chec\u200Ckmate'}
            </span>
        </div>
    )
}

export default CheckmateOverlay
