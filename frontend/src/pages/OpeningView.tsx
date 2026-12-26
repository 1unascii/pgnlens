import { useState, useEffect, useRef, useMemo } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import PlayerBar from '../components/gameview/PlayerBar'
import PieceSetMenu from '../components/shared/PieceSetMenu'
import SidePanel from '../components/openingview/SidePanel'
import type { BookMove } from '../components/openingview/SidePanel'
import playSound from '../utils/playSound'
import { getCapturedPieces, materialAdvantage } from '../utils/chessHelpers'
import { usePieceSet } from '../utils/usePieceSet'
import CheckmateOverlay from '../components/shared/CheckmateOverlay'
import { DEFAULT_DEPTH, depthForElo, loadMyRating } from '../utils/engineStrength'
import EvalBar from '../components/gameview/EvalBar'
import { graphMoves, useEvalBarSetting, useLiveEval } from '../components/openingview/useLiveEval'
import EvalGraph from '../components/gameview/EvalGraph'
import { useBoardSize } from '../components/shared/useBoardSize'
import type { MyRating } from '../utils/engineStrength'

// Cache API responses so we don't re-fetch the same position
const bookMoveCache = new Map<string, { moves: BookMove[], opening?: { name: string } }>()

// Where a practice game starts: the moves that lead there (so the move list and Back work),
// or just a FEN when that's all there is
interface Start { moves: string[], fen: string | null, side: 'white' | 'black' | null, title: string }

// Main component — practice board with book moves and engine fallback. Two ways in:
//   /practice/board/:family/:line                 an opening line from openings.json
//   /practice/position?fen=&moves=&side=&title=   any position (from a game, a tutorial, the network)
//     moves: SAN from the start, space-separated (wins over fen when both are given)
//     side:  your colour; by default the side to move, so you move first
function OpeningView() {
    const pieceSet = usePieceSet()
    const { family, line } = useParams()
    const [search] = useSearchParams()
    const navigate = useNavigate()
    const familyName = decodeURIComponent(family || '')
    const lineName = decodeURIComponent(line || '')
    const fromPosition = !family

    // State
    const [lineStart, setLineStart] = useState<Start | null>(null)
    const [chess] = useState(new Chess())
    const [initialized, setInitialized] = useState(false)
    const [fen, setFen] = useState(chess.fen())
    const [moveList, setMoveList] = useState<string[]>([])
    const [bookMoves, setBookMoves] = useState<BookMove[]>([])
    const [isBookExhausted, setIsBookExhausted] = useState(false)
    const [playerColor, setPlayerColor] = useState<'white' | 'black'>('white')
    // A link can ask for a strength (?elo=1500); otherwise your rating, or the default
    const linkElo = Number(search.get('elo')) || 0
    const [engineDepth, setEngineDepthState] = useState(() => linkElo ? depthForElo(linkElo) : DEFAULT_DEPTH)
    const [myRating, setMyRating] = useState<MyRating | null>(null)
    const strengthTouched = useRef(linkElo > 0)     // you moved the slider: don't override it
    const [currentOpeningName, setCurrentOpeningName] = useState(lineName)

    const [activeCheckSquare, setActiveCheckSquare] = useState<string | null>(null)
    const [showCheckmate, setShowCheckmate] = useState(false)
    const [hoveredMove, setHoveredMove] = useState<string | null>(null)
    const stockfish = useRef<Worker | null>(null)

    // The eval bar is optional; your choice is remembered in this browser
    const [showEval, toggleEval] = useEvalBarSetting('practiceEvalBar')
    const { centipawns: liveEval, evalOf } = useLiveEval(fen, showEval)
    const boardPx = useBoardSize(768, { evalBar: showEval, sidePanel: 270 })   // smaller on phones
    // The positions after each move so far, for the eval graph (positions[0] is the start)
    const positions = useMemo(() => {
        const history = chess.history({ verbose: true })
        return history.length > 0 ? [history[0].before, ...history.map(move => move.after)] : [fen]
    }, [chess, fen])

    // Where to start: the position in the URL, or an opening line from openings.json (fetched below)
    const positionStart = useMemo<Start | null>(() => {
        if (!fromPosition) return null
        const side = search.get('side')
        return {
            // Strip move numbers ("1. e4 e5 2. Nf3" → "e4 e5 Nf3")
            moves: (search.get('moves') || '').replace(/\d+\.+\s*/g, ' ').trim().split(/\s+/).filter(Boolean),
            fen: search.get('fen'),
            side: side === 'white' || side === 'black' ? side : null,
            title: search.get('title') || 'Practice from a position',
        }
    }, [fromPosition, search])
    const start = fromPosition ? positionStart : lineStart

    // A start whose moves or FEN aren't legal can't be played
    const startError = useMemo(() => {
        if (!start) return null
        try {
            const test = new Chess()
            if (start.moves.length > 0) for (const m of start.moves) test.move(m)
            else if (start.fen) test.load(start.fen)
            return null
        } catch {
            return "That position isn't a legal chess position."
        }
    }, [start])

    useEffect(() => {
        if (fromPosition) return
        fetch('/data/openings.json')
            .then(r => r.json())
            .then(data => {
                const lineData = data[familyName]?.lines?.[lineName]
                if (!lineData) return
                const moves = (lineData.moves || '').replace(/\d+\.\s*/g, '').trim().split(/\s+/).filter(Boolean)
                // The side whose opening it is: the one that played the line's last move
                setLineStart({ moves, fen: null, side: moves.length % 2 === 0 ? 'black' : 'white', title: lineName })
            })
    }, [familyName, lineName, fromPosition])

    // Put the board at the start position. Returns false if the moves or FEN don't make sense.
    function setUpStart(s: Start): boolean {
        try {
            chess.reset()
            if (s.moves.length > 0) for (const m of s.moves) chess.move(m)
            else if (s.fen) chess.load(s.fen)
        } catch {
            return false
        }
        setFen(chess.fen())
        setMoveList(s.moves.length > 0 ? s.moves : [])
        setIsBookExhausted(false)
        setCurrentOpeningName(s.title)
        setActiveCheckSquare(null)
        setShowCheckmate(false)
        return true
    }

    // Initialize the board once the start is known
    useEffect(() => {
        if (!start || startError || initialized) return
        if (!setUpStart(start)) return
        const color = start.side ?? (chess.turn() === 'w' ? 'white' : 'black')
        setPlayerColor(color)
        setInitialized(true)

        if (isComputersTurn(color)) {
            setTimeout(() => makeComputerMove(), 800)
        }
    }, [start])

    // With a Chess.com username saved, start the engine near your rating
    useEffect(() => {
        loadMyRating().then(mine => {
            if (!mine) return
            setMyRating(mine)
            if (!strengthTouched.current) setEngineDepthState(depthForElo(mine.rating))
        })
    }, [])

    function setEngineDepth(depth: number) {
        strengthTouched.current = true
        setEngineDepthState(depth)
    }

    // Stockfish WASM setup
    useEffect(() => {
        const base = import.meta.env.BASE_URL
        const worker = new Worker(`${base}stockfish/stockfish.js`)
        worker.postMessage('uci')
        worker.postMessage('isready')
        stockfish.current = worker
        return () => worker.terminate()
    }, [])

    // Fetch book moves when position changes
    useEffect(() => {
        fetchBookMoves(fen)
    }, [fen])

    // Ask Stockfish WASM for a move at the given depth
    function getStockfishMove(fen: string, depth: number): Promise<string | null> {
        return new Promise((resolve) => {
            const worker = stockfish.current
            if (!worker) return resolve(null)
            worker.postMessage(`position fen ${fen}`)
            worker.postMessage(`go depth ${depth}`)
            worker.onmessage = (event) => {
                if (event.data.startsWith('bestmove')) {
                    resolve(event.data.split(' ')[1])
                }
            }
        })
    }

    // Fetch book moves from the Lichess explorer API (cached)
    async function fetchBookMoves(currentFen: string) {
        // Check cache first
        if (bookMoveCache.has(currentFen)) {
            const cached = bookMoveCache.get(currentFen)!
            setBookMoves(cached.moves)
            setIsBookExhausted(cached.moves.length === 0)
            if (cached.opening) setCurrentOpeningName(cached.opening.name)
            return
        }

        const encodedFen = encodeURIComponent(currentFen)
        const response = await fetch(
            `/api/lichess-explorer/`
            + `?fen=${encodedFen}`
            + `&ratings=1600,1800,2000`
            + `&speeds=blitz,rapid`
        )
        const data = await response.json()

        // Cache the result
        bookMoveCache.set(currentFen, { moves: data.moves || [], opening: data.opening })

        setBookMoves(data.moves || [])
        setIsBookExhausted((data.moves || []).length === 0)
        if (data.opening) {
            setCurrentOpeningName(data.opening.name || '')
        }
    }

    // Highlight the king square on check or checkmate
    function flashCheckHighlight() {
        if (chess.isCheckmate()) {
            const kingSquare = chess.board().flat().find(
                sq => sq && sq.type === 'k' && sq.color === chess.turn()
            )
            if (kingSquare) {
                setActiveCheckSquare(kingSquare.square)
            }
            setShowCheckmate(true)
        } else if (chess.isCheck()) {
            const kingSquare = chess.board().flat().find(
                sq => sq && sq.type === 'k' && sq.color === chess.turn()
            )
            if (kingSquare) {
                setActiveCheckSquare(kingSquare.square)
                setTimeout(() => setActiveCheckSquare(null), 1200)
            }
        } else {
            setActiveCheckSquare(null)
        }
    }

    // Apply a UCI move to the board, play the appropriate sound, and check for check/checkmate
    function applyMoveAndSound(moveUCI: string) {
        // Stockfish WASM sometimes outputs castling in Chess960 format
        // (king to rook square) instead of standard UCI (king to destination).
        // Convert: e1h1 → e1g1, e1a1 → e1c1, e8h8 → e8g8, e8a8 → e8c8
        const castlingMap: Record<string, string> = {
            'e1h1': 'e1g1', 'e1a1': 'e1c1',
            'e8h8': 'e8g8', 'e8a8': 'e8c8',
        }
        const normalizedUCI = castlingMap[moveUCI] || moveUCI

        const move = chess.move({
            from: normalizedUCI.slice(0, 2),
            to: normalizedUCI.slice(2, 4),
            promotion: normalizedUCI[4] || undefined,
        })
        if (!move) return null
        setFen(chess.fen())
        setMoveList(prev => [...prev, move.san])
        playSound(
            move.san.startsWith('O-O') ? 'Castle'
            : move.captured ? 'Capture'
            : 'Move',
            chess.isCheck()
        )
        flashCheckHighlight()
        return move
    }

    // Pick a random book move weighted by how often it's played
    function pickBookMove(moves: BookMove[]): string {
        const totalGames = moves.reduce(
            (sum, m) => sum + m.white + m.draws + m.black, 0
        )
        let roll = Math.random() * totalGames
        for (const move of moves) {
            roll -= (move.white + move.draws + move.black)
            if (roll <= 0) return move.uci
        }
        return moves[0].uci
    }

    // Computer's turn: try a book move first, fall back to Stockfish engine
    async function makeComputerMove() {
        if (chess.isGameOver()) return
        await new Promise(r => setTimeout(r, 300))

        try {
            const currentFen = chess.fen()
            let currentBookMoves: BookMove[]

            // Check cache first
            if (bookMoveCache.has(currentFen)) {
                currentBookMoves = bookMoveCache.get(currentFen)!.moves
            } else {
                const encodedFen = encodeURIComponent(currentFen)
                const response = await fetch(
                    `/api/lichess-explorer/`
                    + `?fen=${encodedFen}`
                    + `&ratings=1600,1800,2000`
                    + `&speeds=blitz,rapid`
                )
                const data = await response.json()
                currentBookMoves = data.moves || []
                bookMoveCache.set(currentFen, { moves: currentBookMoves, opening: data.opening })
            }

            let moveUCI: string | null = null

            if (currentBookMoves.length > 0) {
                moveUCI = pickBookMove(currentBookMoves)
            } else {
                setIsBookExhausted(true)
                moveUCI = await getStockfishMove(chess.fen(), engineDepth)
            }

            if (moveUCI) {
                applyMoveAndSound(moveUCI)
            }
        } catch (error) {
            console.error('Computer move failed:', error)
            setIsBookExhausted(true)
            const moveUCI = await getStockfishMove(chess.fen(), engineDepth)
            if (moveUCI) {
                applyMoveAndSound(moveUCI)
            }
        }
    }

    // Handle when the player drags and drops a piece
    function onDrop({ sourceSquare, targetSquare }:
        { sourceSquare: string, targetSquare: string | null }): boolean {
        if (!targetSquare) return false

        if (isComputersTurn()) return false

        let move
        try {
            move = chess.move({
                from: sourceSquare,
                to: targetSquare,
                promotion: 'q',
            })
        } catch {
            playSound('Error')
            return false
        }
        if (!move) {
            playSound('Error')
            return false
        }

        setFen(chess.fen())
        setMoveList(prev => [...prev, move.san])
        playSound(
            move.san.startsWith('O-O') ? 'Castle'
            : move.captured ? 'Capture'
            : 'Move',
            chess.isCheck()
        )
        flashCheckHighlight()

        if (!chess.isGameOver()) {
            setTimeout(() => makeComputerMove(), 400)
        }
        return true
    }

    // Check if it's the computer's turn to move
    function isComputersTurn(color: 'white' | 'black' = playerColor): boolean {
        const isWhiteTurn = chess.turn() === 'w'
        return (color === 'white' && !isWhiteTurn)
            || (color === 'black' && isWhiteTurn)
    }

    // Player clicked a book move from the sidebar — play it and trigger computer response
    function playBookMove(uci: string) {
        applyMoveAndSound(uci)
        if (isComputersTurn() && !chess.isGameOver()) {
            setTimeout(() => makeComputerMove(), 400)
        }
    }

    // Undo one move
    function undoLastMove() {
        if (!chess.undo()) return
        setFen(chess.fen())
        setMoveList(prev => prev.slice(0, -1))
    }

    // Reset board back to the starting position
    function resetBoard() {
        if (!start || !setUpStart(start)) return

        if (isComputersTurn()) {
            setTimeout(() => makeComputerMove(), 800)
        }
    }

    // Switch which side the player is playing
    function toggleColor() {
        const newColor = playerColor === 'white' ? 'black' : 'white'
        setPlayerColor(newColor)
        if (isComputersTurn(newColor) && !chess.isGameOver()) {
            setTimeout(() => makeComputerMove(), 500)
        }
    }

    if (startError) return <div className="p-4">{startError}</div>
    if (!initialized) return <div className="p-4">Loading...</div>

    // Moves before the first one in the list (a FEN start from the middle of a game), for numbering
    const startPly = start && start.moves.length === 0 && start.fen ? pliesBefore(start.fen) : 0

    const { whiteCaptured, blackCaptured } = getCapturedPieces(fen)
    const opponentCaptured = playerColor === 'white' ? whiteCaptured : blackCaptured
    const playerCaptured = playerColor === 'white' ? blackCaptured : whiteCaptured
    // Your material lead in points (negative when the computer is ahead)
    const myLead = materialAdvantage(fen) * (playerColor === 'white' ? 1 : -1)

    return (
        <div className="max-w-6xl mx-auto p-4 relative">
            {/* Checkmate overlay */}

            {/* Screen flash on checkmate */}
            {showCheckmate && (
                <div className="fixed inset-0 bg-red-500/40 z-50 pointer-events-none"
                     style={{ animation: 'checkmateFlash 2s ease-out forwards' }} />
            )}

            <button
                onClick={() => (fromPosition ? navigate(-1) : navigate('/practice'))}
                className="mb-4 text-sm hover:underline"
            >
                {fromPosition ? '← Back' : '← Back to openings'}
            </button>
            <p className="font-bold mb-2">{currentOpeningName}</p>

            {/* Side panel beside the board on wide screens, under it on phones */}
            <div className="flex flex-col lg:flex-row gap-4">
                {/* Board column */}
                <div>
                    {/* Top player (opponent) */}
                    <PlayerBar
                        name={playerColor === 'white' ? 'Computer (Black)' : 'Computer (White)'}
                        elo={null}
                        capturedPieces={opponentCaptured}
                        advantage={-myLead}
                    />

                <div className="flex gap-2">
                {showEval && <EvalBar centipawns={liveEval} orientation={playerColor} height={boardPx} />}
                <div className="relative shrink-0" style={{ width: boardPx }}>
                    <Chessboard options={{
                        position: fen,
                        onPieceDrop: onDrop,
                        boardOrientation: playerColor,
                        pieces: pieceSet,
                        darkSquareStyle: { backgroundColor: '#999' },
                        lightSquareStyle: { backgroundColor: '#ddd' },
                        squareStyles: {
                            ...(activeCheckSquare ? {
                                [activeCheckSquare]: showCheckmate ? {
                                    animation: 'kingPulse 2.5s ease-in-out infinite',
                                } : {
                                    backgroundColor: 'rgba(255, 0, 0, 0.5)',
                                    transition: 'background-color 0.8s ease-out',
                                    animation: 'king-wiggle 0.4s ease-in-out',
                                }
                            } : {}),
                            ...(hoveredMove ? {
                                [hoveredMove.slice(0, 2)]: {
                                    backgroundColor: 'rgba(59, 130, 246, 0.4)',
                                },
                                [hoveredMove.slice(2, 4)]: {
                                    backgroundColor: 'rgba(59, 130, 246, 0.4)',
                                },
                            } : {}),
                        },
                        arrows: hoveredMove ? [{
                            startSquare: hoveredMove.slice(0, 2),
                            endSquare: hoveredMove.slice(2, 4),
                            color: 'rgba(59, 130, 246, 0.7)',
                        }] : [],
                    }} />

                    {showCheckmate && activeCheckSquare && (
                        <CheckmateOverlay square={activeCheckSquare} orientation={playerColor} boardPx={boardPx} />
                    )}
                </div>
                </div>

                    {/* Bottom player (you) */}
                    <PlayerBar
                        name={playerColor === 'white' ? 'You (White)' : 'You (Black)'}
                        elo={null}
                        capturedPieces={playerCaptured}
                        advantage={myLead}
                    />
                    <PieceSetMenu className="mt-2" />
                </div>

                {/* Side panel */}
                <SidePanel
                    currentOpeningName={currentOpeningName}
                    isBookExhausted={isBookExhausted}
                    playerColor={playerColor}
                    isWhiteTurn={chess.turn() === 'w'}
                    engineDepth={engineDepth}
                    setEngineDepth={setEngineDepth}
                    showEval={showEval}
                    onToggleEval={toggleEval}
                    evalGraph={showEval && (
                        <EvalGraph moves={graphMoves(positions, evalOf)} currentMoveIndex={positions.length - 1} orientation={playerColor} />
                    )}
                    bookMoves={bookMoves}
                    moveList={moveList}
                    startPly={startPly}
                    strengthNote={myRating && depthForElo(myRating.rating) === engineDepth
                        ? `Set from your Chess.com ${myRating.timeClass} rating (${myRating.rating})`
                        : undefined}
                    onToggleColor={toggleColor}
                    onPlayBookMove={playBookMove}
                    onUndoLastMove={undoLastMove}
                    onResetBoard={resetBoard}
                    hoveredMove={hoveredMove}
                    setHoveredMove={setHoveredMove}
                />
            </div>
        </div>
    )
}

// How many plies were played before a FEN's position ("... b KQkq - 0 5" → 9)
function pliesBefore(fen: string): number {
    const [, turn, , , , fullmove] = fen.split(' ')
    return (Math.max(1, Number(fullmove) || 1) - 1) * 2 + (turn === 'b' ? 1 : 0)
}

export default OpeningView
