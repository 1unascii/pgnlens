import { useState, useEffect, useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import type { Game } from '../types'
import EvalBar from '../components/gameview/EvalBar'
import PlayerBar from '../components/gameview/PlayerBar'
import PieceSetMenu from '../components/shared/PieceSetMenu'
import { useBoardSize } from '../components/shared/useBoardSize'
import SidePanel from '../components/gameview/SidePanel'
import TopMoves from '../components/gameview/TopMoves'
import { useTopMoves } from '../components/gameview/useTopMoves'
import { storeEval } from '../utils/evalCache'
import playSound from '../utils/playSound'
import { getCapturedPieces, materialAdvantage } from '../utils/chessHelpers'
import { usePieceSet } from '../utils/usePieceSet'
import PlayPositionButton from '../components/shared/PlayPositionButton'
import { formatPlayed } from '../utils/gameDate'
import { useTapToMove } from '../components/shared/useTapToMove'
import { getToken } from '../utils/session'

// Games are private to the account (or guest) whose report they're in
function gameHeaders(): Record<string, string> {
    const token = getToken()
    return token ? { Authorization: `Token ${token}` } : {}
}

function GameView() {
    const pieceSet = usePieceSet()
    const boardPx = useBoardSize(768, { evalBar: true, sidePanel: 370 })   // smaller on phones
    const { id } = useParams()
    const [searchParams] = useSearchParams()
    const boardOrientation = searchParams.get('color') === 'black' ? 'black' : 'white'
    const playerColor = searchParams.get('color') || 'white'
    const [game, setGame] = useState<Game | null>(null)
    const [loadError, setLoadError] = useState<'login' | 'missing' | 'failed' | null>(null)
    const playerName = playerColor === 'white' ? game?.white_player : game?.black_player
    const opponentName = playerColor === 'white' ? game?.black_player : game?.white_player
    const playerElo = playerColor === 'white' ? game?.white_elo : game?.black_elo
    const opponentElo = playerColor === 'white' ? game?.black_elo : game?.white_elo
    const [currentMoveIndex, setCurrentMoveIndex] = useState(0)
    const [FENpositions, setFENPositions] = useState<string[]>([])
    const [sanMoves, setSanMoves] = useState<string[]>([])   // the game's moves in SAN, for "Play this position vs Stockfish"
    const [moveSoundType, setMoveSoundType] = useState<('Move' | 'Capture' | 'Castle')[]>([])
    const [checkSquares, setCheckSquares] = useState<(string | null)[]>([])
    const [activeCheckSquare, setActiveCheckSquare] = useState<string | null>(null)
    const [FENComputed, setFENComputed] = useState(false)
    
    //FEN matches (the last FEN match that was reached)
    const [ecoLookup, setEcoLookup] = useState<Record<string, { eco: string, name: string }>>({})
    const [FENMatches, setFENMatches] = useState<{ name: string, halfMove: number }[]>([])

    useEffect(() => {
        fetch('/data/eco.json', { cache: 'no-cache' })
            .then(response => response.json())
            .then(data => setEcoLookup(data))
    }, [])

    // Moves you've tried from the game's current position (UCI), by clicking a top move or
    // dragging a piece. Going to any move of the game clears them.
    const [explore, setExplore] = useState<string[]>([])
    const [hoveredMove, setHoveredMove] = useState<string | null>(null)

    function goToMove(halfMove: number) {
        setExplore([])
        setHoveredMove(null)
        if (halfMove > 0 || currentMoveIndex > 0) {
            const goingBack = halfMove < currentMoveIndex
            const soundIndex = goingBack ? currentMoveIndex : halfMove
            playSound(moveSoundType[soundIndex], !!checkSquares[soundIndex])
        }
        setCurrentMoveIndex(halfMove)
        setActiveCheckSquare(null)
        if (checkSquares[halfMove]) {
            setTimeout(() => {
                setActiveCheckSquare(checkSquares[halfMove])
                setTimeout(() => setActiveCheckSquare(null), 1200)
            }, 50)
        }
    }

    useEffect(() => {
        fetch(`/api/games/${id}/`, { headers: gameHeaders() })
            .then(async response => {
                if (response.ok) {
                    setGame(await response.json())
                    setLoadError(null)
                } else setLoadError(response.status === 401 ? 'login' : response.status === 404 ? 'missing' : 'failed')
            })
            .catch(error => {
                console.error('Error fetching game data:', error)
                setLoadError('failed')
            })
    }, [id])

    useEffect(() => {
        if (!game || FENComputed || game.moves.length === 0 || Object.keys(ecoLookup).length === 0) return
  
        const chess = new Chess()
        const fenList = [chess.fen()]
        const sans: string[] = []
        const soundTypes: ('Move' | 'Capture' | 'Castle')[] = ['Move']
        const checks: (string | null)[] = [null]
        const matches: { name: string, halfMove: number }[] = []

        let halfMove = 0
        for (const move of game.moves) {
            for (const side of [move.white_move, move.black_move]) {
                if (side) {
                    try {
                        const result = chess.move({
                            from: side.slice(0, 2),
                            to: side.slice(2, 4),
                            promotion: side[4] || undefined,
                        })
                        halfMove++
                        fenList.push(chess.fen())
                        sans.push(result.san)
                        soundTypes.push(
                            result.san.startsWith('O-O') ? 'Castle'
                            : result.captured ? 'Capture'
                            : 'Move'
                        )
                        if (chess.isCheck()) {
                            const kingSquare = chess.board().flat().find(
                                sq => sq && sq.type === 'k' && sq.color === chess.turn()
                            )
                            checks.push(kingSquare ? kingSquare.square : null)
                        } else {
                            checks.push(null)
                        }

                        if (ecoLookup[chess.fen()]) {
                            matches.push({
                                name: ecoLookup[chess.fen()].name,
                                halfMove: halfMove,
                            })
                        }
                    } catch (error) {
                        console.log('Error parsing move:', side, error)
                    }
                }
            }
        }
        setFENPositions(fenList)
        setSanMoves(sans)
        setMoveSoundType(soundTypes)
        setCheckSquares(checks)
        setFENMatches(matches)
        setFENComputed(true)
    }, [game, ecoLookup, FENComputed])

    const [polling, setPolling] = useState(false)

    // Two-pass Stockfish analysis: depth 8 (sync), then 1.5M nodes (background with polling)
    useEffect(() => {
        if (!game) return

        // Skip if already analyzed
        if (game.analysis_complete) return
        const alreadyAnalyzed = game.moves.every((move: any) =>
            (!move.white_move || move.white_eval !== null) &&
            (!move.black_move || move.black_eval !== null)
        )
        if (alreadyAnalyzed) return

        // Pass 1: depth 8 — synchronous, quick evals
        fetch(`/api/games/${id}/analyze/?depth=8`, { headers: gameHeaders() })
            .then(r => { if (!r.ok) throw new Error(`Depth 8 failed: ${r.status}`); return r.json() })
            .then(data => {
                if (data.moves) setGame(prev => prev ? { ...prev, moves: data.moves } : prev)
                // Pass 2: 1.5M nodes — background thread, poll for progressive updates
                fetch(`/api/games/${id}/analyze/?nodes=1500000`, { headers: gameHeaders() })
                setPolling(true)
            })
            .catch(error => console.error('Analysis error:', error))
    }, [game?.id])

    // Poll game data to pick up partial results from background analysis.
    // Stops when analysis_complete is true.
    useEffect(() => {
        if (!polling || !game) return

        const poll = setInterval(() => {
            fetch(`/api/games/${id}/`, { headers: gameHeaders() })
                .then(r => r.json())
                .then(data => {
                    if (data.moves) setGame(prev => prev ? { ...prev, moves: data.moves } : prev)
                    if (data.analysis_complete) {
                        clearInterval(poll)
                        setPolling(false)
                    }
                })
        }, 1000)

        return () => clearInterval(poll)
    }, [polling, game?.id])

    // The game's evals go into the eval cache, so the practice board (or any board that
    // reaches these positions) shows them without working them out again
    useEffect(() => {
        if (!game || FENpositions.length === 0) return
        const depth = game.analysis_complete ? 22 : 8     // 1.5M nodes is about depth 22; the quick pass is depth 8
        let ply = 0
        for (const move of game.moves) {
            for (const [played, score] of [[move.white_move, move.white_eval], [move.black_move, move.black_eval]] as const) {
                if (!played) continue
                ply++
                if (score !== null && score !== undefined && FENpositions[ply]) storeEval(FENpositions[ply], score, depth)
            }
        }
    }, [game, FENpositions])

    // The position on the board: the game's, or where your exploring has got to
    const gameFen = FENpositions[currentMoveIndex] ?? null
    const explored = useMemo(() => {
        if (!gameFen || explore.length === 0) return null
        const chess = new Chess(gameFen)
        const sans: string[] = []
        const labels: string[] = []       // with move numbers, e.g. "15. Bxf6", "gxf6"
        try {
            for (const uci of explore) {
                const white = chess.turn() === 'w'
                const number = chess.moveNumber()
                const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined })
                sans.push(move.san)
                labels.push(white ? `${number}. ${move.san}` : labels.length === 0 ? `${number}... ${move.san}` : move.san)
            }
        } catch {
            return null
        }
        return { fen: chess.fen(), sans, labels }
    }, [gameFen, explore])
    const shownFen = explored?.fen ?? gameFen
    const topLines = useTopMoves(shownFen)

    // Play a move on the board to explore it. The game's own next move just steps forward.
    function exploreMove(uci: string) {
        if (!shownFen) return
        const chess = new Chess(shownFen)
        let move
        try {
            move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined })
        } catch {
            return
        }
        if (explore.length === 0 && chess.fen() === FENpositions[currentMoveIndex + 1]) {
            goToMove(currentMoveIndex + 1)
            return
        }
        playSound(move.san.startsWith('O-O') ? 'Castle' : move.captured ? 'Capture' : 'Move', chess.isCheck())
        setHoveredMove(null)
        setExplore(moves => [...moves, move.from + move.to + (move.promotion ?? '')])
    }

    function onExploreDrop({ sourceSquare, targetSquare }: { sourceSquare: string, targetSquare: string | null }): boolean {
        if (!targetSquare || !shownFen) return false
        const chess = new Chess(shownFen)
        try {
            const move = chess.move({ from: sourceSquare, to: targetSquare, promotion: 'q' })
            exploreMove(move.from + move.to + (move.promotion ?? ''))
            return true
        } catch {
            return false
        }
    }

    // Tap a piece, then a square, to explore a move (phones)
    const tap = useTapToMove(shownFen, onExploreDrop)

    if (loadError === 'login') {
        return <div className="p-8"><Link to="/login" className="underline">Log in</Link> to see this game.</div>
    }
    if (loadError === 'missing') return <div className="p-8">This game isn't in any of your reports.</div>
    if (loadError === 'failed') return <div className="p-8">Couldn't load this game.</div>
    if (!game || FENpositions.length === 0 || !shownFen) return <div>Loading...</div>

    // Find the most recent opening match for this position
    const currentFENMatch = FENMatches
      .filter(match => match.halfMove <= currentMoveIndex)
      .at(-1)

    // Get the move record for the current position
    const moveIndex = Math.floor((currentMoveIndex - 1) / 2)
    const currentMoveRecord = currentMoveIndex === 0 ? null : game.moves[moveIndex]
    const isWhiteMove = currentMoveIndex % 2 === 1

    // Get classification and eval for the current move
    let classification = null
    let currentEval: number | null = 0
    if (currentMoveRecord) {
        if (isWhiteMove) {
            classification = currentMoveRecord.white_classification
            currentEval = currentMoveRecord.white_eval ?? null
        } else {
            classification = currentMoveRecord.black_classification
            currentEval = currentMoveRecord.black_eval ?? null
        }
    }
  
    
    const { whiteCaptured, blackCaptured } = getCapturedPieces(shownFen)

    // White's material lead in points (negative when Black is ahead)
    const whiteLead = materialAdvantage(shownFen)

    // While exploring, the bar shows Stockfish's eval of the explored position; before the
    // game is analysed, its eval of the game position
    const barEval = explored ? (topLines[0]?.cp ?? null) : (currentEval ?? topLines[0]?.cp ?? null)

    // Arrows: the best move in green, the one you're pointing at in blue
    const arrows = [
        ...(topLines[0] ? [{ startSquare: topLines[0].uci.slice(0, 2), endSquare: topLines[0].uci.slice(2, 4), color: 'rgba(34, 197, 94, 0.75)' }] : []),
        ...(hoveredMove && hoveredMove !== topLines[0]?.uci
            ? [{ startSquare: hoveredMove.slice(0, 2), endSquare: hoveredMove.slice(2, 4), color: 'rgba(59, 130, 246, 0.75)' }] : []),
    ]

    // Where the exploring started, e.g. "14... Nf6" (or "the start")
    const exploringFrom = currentMoveIndex === 0 ? 'the start'
        : `${Math.floor((currentMoveIndex - 1) / 2) + 1}.${currentMoveIndex % 2 === 0 ? '..' : ''} ${sanMoves[currentMoveIndex - 1]}`

    //pieces captured BY the player (opponent's missing pieces)
    const opponentMissingPieces = playerColor === 'white'
        ? blackCaptured
        : whiteCaptured

    //pieces captured BY the opponent (player's missing pieces)
    const playerMissingPieces = playerColor === 'white'
    ? whiteCaptured
    : blackCaptured

    return (
        <div className="bg-white dark:bg-gray-800 p-2 sm:p-4">
            {/* Side panel beside the board on wide screens, under it on phones */}
            <div className="flex flex-col lg:flex-row gap-4">
                {/* Left column: opponent bar, eval bar + board, player bar */}
                <div>
                    <PlayerBar name={opponentName} elo={opponentElo} capturedPieces={playerMissingPieces}
                        advantage={playerColor === 'white' ? -whiteLead : whiteLead} />
                    <div className="flex gap-2">
                        <EvalBar centipawns={barEval} orientation={boardOrientation} height={boardPx} />
                        <div style={{ width: boardPx }}>
                            <Chessboard options={{
                                position: shownFen,
                                onPieceDrop: onExploreDrop,       // drag a piece to explore a move
                                onSquareClick: tap.onSquareClick,
                                arrows,
                                pieces: pieceSet,
                                darkSquareStyle: { backgroundColor: '#999' },
                                lightSquareStyle: { backgroundColor: '#ddd' },
                                boardOrientation: boardOrientation,
                                squareStyles: {
                                    ...(activeCheckSquare ? {
                                        [activeCheckSquare]: {
                                            backgroundColor: 'rgba(255, 0, 0, 0.5)',
                                            transition: 'background-color 0.8s ease-out',
                                            animation: 'king-wiggle 0.4s ease-in-out',
                                        }
                                    } : {}),
                                    ...tap.squareStyles,
                                },
                            }} />
                        </div>
                    </div>
                    <PlayerBar name={playerName} elo={playerElo} capturedPieces={opponentMissingPieces}
                        advantage={playerColor === 'white' ? whiteLead : -whiteLead} />
                    <PieceSetMenu className="mt-2 mr-3" />
                    {/* Take over from this position against Stockfish, as the report's player */}
                    <PlayPositionButton
                        from={{
                            moves: [...sanMoves.slice(0, currentMoveIndex), ...(explored?.sans ?? [])],
                            fen: shownFen,
                            side: boardOrientation,
                            title: `${game.white_player} vs ${game.black_player}${currentMoveIndex > 0 ? `, after ${exploringFrom}` : ''}${
                                explored ? ` then ${explored.labels.join(' ')}` : ''}`,
                        }}
                        className="mt-2"
                    />
                </div>
    
                {/* Right column: classification, move list, opening, eval graph, nav */}
                <SidePanel
                    classification={classification}
                    currentEval={currentEval}
                    moves={game.moves}
                    currentMoveIndex={currentMoveIndex}
                    totalHalfMoves={FENpositions.length - 1}
                    result={game.result}
                    termination={game.termination}
                    played={formatPlayed(game.date, game.end_time)}
                    openingFamily={game.opening_family}
                    openingMatch={currentFENMatch?.name ?? null}
                    orientation={boardOrientation}
                    topMoves={
                        <TopMoves
                            fen={shownFen}
                            lines={topLines}
                            onPlay={exploreMove}
                            onHover={setHoveredMove}
                            exploring={explored?.labels ?? []}
                            exploringFrom={exploringFrom}
                            onBackToGame={() => goToMove(currentMoveIndex)}
                        />
                    }
                    onMoveClick={goToMove}
                    onStart={() => goToMove(0)}
                    onBack={() => goToMove(Math.max(0, currentMoveIndex - 1))}
                    onForward={() => goToMove(Math.min(FENpositions.length - 1, currentMoveIndex + 1))}
                    onEnd={() => goToMove(FENpositions.length - 1)}
                />
            </div>
        </div>
    )
}

export default GameView
