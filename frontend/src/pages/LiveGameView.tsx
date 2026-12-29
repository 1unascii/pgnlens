import { useState, useEffect, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import PlayerBar from '../components/gameview/PlayerBar'
import PieceSetMenu from '../components/shared/PieceSetMenu'
import { useBoardSize } from '../components/shared/useBoardSize'
import playSound from '../utils/playSound'
import { getCapturedPieces, materialAdvantage } from '../utils/chessHelpers'
import { usePieceSet } from '../utils/usePieceSet'
import { useTapToMove } from '../components/shared/useTapToMove'
import { ensureToken } from '../utils/session'

// Piece values for material score
const PIECE_VALUES: Record<string, number> = {
    K: 0, Q: 9, R: 5, B: 3, N: 3, P: 1,
    k: 0, q: 9, r: 5, b: 3, n: 3, p: 1,
}

function getMaterialScore(whiteCaptured: string[], blackCaptured: string[]): number {
    const whiteScore = blackCaptured.reduce((sum, p) => sum + (PIECE_VALUES[p] || 0), 0)
    const blackScore = whiteCaptured.reduce((sum, p) => sum + (PIECE_VALUES[p] || 0), 0)
    return whiteScore - blackScore
}

function formatTime(seconds: number, isDaily: boolean): string {
    if (isDaily) {
        const days = Math.floor(seconds / 86400)
        const hours = Math.floor((seconds % 86400) / 3600)
        const minutes = Math.floor((seconds % 3600) / 60)
        if (days > 0) return `${days}d ${hours}h`
        if (hours > 0) return `${hours}h ${minutes}m`
        return `${minutes}m`
    }
    if (seconds <= 0) return '0:00'
    if (seconds < 10) return `0:${seconds.toFixed(1).padStart(4, '0')}`
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
}

function ClockDisplay({ time, isActive, status, isDaily }: {
    time: number, isActive: boolean, status: string, isDaily: boolean
}) {
    return (
        <div className={`font-mono text-lg font-bold px-3 py-1 rounded
            ${status === 'active' && isActive ? 'bg-white text-black' : 'bg-gray-700 text-gray-400'}
            ${status === 'active' && isActive && time < 30 ? 'text-red-600' : ''}`}>
            {formatTime(time, isDaily)}
        </div>
    )
}

function LiveGameView() {
    const pieceSet = usePieceSet()
    const boardPx = useBoardSize(768, { sidePanel: 270 })   // smaller on phones; no eval in a live game
    const { gameId } = useParams()
    const [chess] = useState(new Chess())
    const [fen, setFen] = useState(chess.fen())
    const [status, setStatus] = useState('waiting')
    const [white, setWhite] = useState('')
    const [black, setBlack] = useState<string | null>(null)
    const [myColor, setMyColor] = useState<'white' | 'black'>('white')
    const [moveList, setMoveList] = useState<string[]>([])
    const ws = useRef<WebSocket | null>(null)
    const moveListRef = useRef<HTMLDivElement>(null)
    const [activeCheckSquare, setActiveCheckSquare] = useState<string | null>(null)

    // Clock state — refs so the interval always reads current values
    const whiteTimeRef = useRef(600)
    const blackTimeRef = useRef(600)
    const lastMoveTimestampRef = useRef<number | null>(null)
    const serverTimeDeltaRef = useRef(0)
    const [timeMode, setTimeMode] = useState<'total' | 'per_move'>('total')
    const [displayWhiteTime, setDisplayWhiteTime] = useState<number>(600)
    const [displayBlackTime, setDisplayBlackTime] = useState<number>(600)

    function flashCheckHighlight() {
        if (chess.isCheck()) {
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

    function applyMove(moveUCI: string) {
        const result = chess.move({
            from: moveUCI.slice(0, 2),
            to: moveUCI.slice(2, 4),
            promotion: moveUCI[4] || undefined,
        })
        setFen(chess.fen())
        return result
    }

    function syncClock(data: { white_time?: number, black_time?: number, server_time?: string }) {
        if (data.white_time !== undefined) {
            whiteTimeRef.current = data.white_time
            setDisplayWhiteTime(data.white_time)
        }
        if (data.black_time !== undefined) {
            blackTimeRef.current = data.black_time
            setDisplayBlackTime(data.black_time)
        }
        if (data.server_time) {
            const serverNow = new Date(data.server_time).getTime()
            serverTimeDeltaRef.current = Date.now() - serverNow
            lastMoveTimestampRef.current = serverNow
        }
    }

    useEffect(() => {
        // Close any existing connection before creating a new one
        if (ws.current) {
            ws.current.close()
        }

        // Someone opening a shared link with no account gets a guest one before connecting
        let cancelled = false
        let socket: WebSocket | null = null
        const connect = (authToken: string) => {
            if (cancelled) return
            // In dev, connect directly to Django (Vite proxy doesn't reliably forward WS data frames)
            // Build WebSocket URL — dev uses localhost, production uses the same host
            const isDev = window.location.port === '5173'

            let wsProtocol = 'ws'
            let wsHost = 'localhost:8002'
            if (!isDev) {
                wsProtocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
                wsHost = window.location.host
            }
            const wsUrl = `${wsProtocol}://${wsHost}/ws/game/${gameId}/?token=${authToken}`
            socket = new WebSocket(wsUrl)

            // Set the ref immediately so handlers always use the latest socket
            ws.current = socket

            socket.onopen = () => console.log('WebSocket connected')

            socket.onmessage = (event) => {
                const data = JSON.parse(event.data)
                console.log('[WS] Received:', data.type, data)

                if (data.type === 'game_state') {
                    chess.load(data.fen)
                    setFen(data.fen)
                    setStatus(data.status)
                    setWhite(data.white)
                    setBlack(data.black)
                    if (data.moves) setMoveList(data.moves)
                    if (data.time_mode) setTimeMode(data.time_mode)
                    const username = localStorage.getItem('username')
                    if (data.black === username) setMyColor('black')
                    // Show time_control before game starts, actual times after
                    const initialWhite = data.white_time > 0 ? data.white_time : data.time_control
                    const initialBlack = data.black_time > 0 ? data.black_time : data.time_control
                    whiteTimeRef.current = initialWhite
                    blackTimeRef.current = initialBlack
                    setDisplayWhiteTime(initialWhite)
                    setDisplayBlackTime(initialBlack)
                    if (data.status === 'active') syncClock(data)
                }

                if (data.type === 'game_move') {
                    // If the board already matches (we made this move locally), skip applyMove
                    if (chess.fen() === data.fen) {
                        setStatus(data.status)
                        setMoveList(prev => [...prev, data.move])
                        syncClock(data)
                    } else {
                        const result = applyMove(data.move)
                        setStatus(data.status)
                        setMoveList(prev => [...prev, data.move])
                        playSound(
                            result?.san.startsWith('O-O') ? 'Castle'
                            : result?.captured ? 'Capture'
                            : 'Move',
                            chess.isCheck()
                        )
                        flashCheckHighlight()
                        syncClock(data)
                    }
                }

                if (data.type === 'player_joined') {
                    setWhite(data.white)
                    setBlack(data.black)
                    setStatus('active')
                    const username = localStorage.getItem('username')
                    setMyColor(data.black === username ? 'black' : 'white')
                    syncClock(data)
                }

                if (data.type === 'game_over') {
                    setStatus(data.status)
                    alert(data.message)
                }
            }

            socket.onclose = () => console.log('WebSocket disconnected')
        }

        ensureToken().then(connect).catch(() => setStatus("couldn't connect, please refresh"))

        return () => {
            cancelled = true
            socket?.close()
        }
    }, [gameId])

    // Countdown timer — ticks every 100ms
    useEffect(() => {
        if (status !== 'active') return

        const interval = setInterval(() => {
            if (lastMoveTimestampRef.current === null) return

            const elapsed = (Date.now() - serverTimeDeltaRef.current - lastMoveTimestampRef.current) / 1000
            const isWhiteTurn = chess.turn() === 'w'

            if (isWhiteTurn) {
                setDisplayWhiteTime(Math.max(0, whiteTimeRef.current - elapsed))
                setDisplayBlackTime(blackTimeRef.current)
            } else {
                setDisplayWhiteTime(whiteTimeRef.current)
                setDisplayBlackTime(Math.max(0, blackTimeRef.current - elapsed))
            }

            // Send clock_flag if active player's time hits zero
            const activeTime = isWhiteTurn
                ? whiteTimeRef.current - elapsed
                : blackTimeRef.current - elapsed
            if (activeTime <= 0 && ws.current?.readyState === WebSocket.OPEN) {
                ws.current.send(JSON.stringify({ type: 'clock_flag' }))
            }
        }, 100)

        return () => clearInterval(interval)
    }, [status])

    // Auto-scroll move list
    useEffect(() => {
        if (moveListRef.current) {
            moveListRef.current.scrollTop = moveListRef.current.scrollHeight
        }
    }, [moveList])

    function onDrop({ sourceSquare, targetSquare }:
        { sourceSquare: string, targetSquare: string | null }): boolean {
        if (!targetSquare) return false

        // Only allow moves on your turn
        const isWhiteTurn = chess.turn() === 'w'
        if ((myColor === 'white' && !isWhiteTurn) || (myColor === 'black' && isWhiteTurn)) {
            return false
        }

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
        playSound(
            move.san.startsWith('O-O') ? 'Castle'
            : move.captured ? 'Capture'
            : 'Move',
            chess.isCheck()
        )
        flashCheckHighlight()

        // Send move to server
        ws.current?.send(JSON.stringify({
            type: 'move',
            move: sourceSquare + targetSquare + (move.promotion ? move.promotion : ''),
        }))
        return true
    }

    function handleResign() {
        ws.current?.send(JSON.stringify({ type: 'resign' }))
    }

    function handleJoin() {
        if (ws.current?.readyState === WebSocket.OPEN)
            ws.current.send(JSON.stringify({ type: 'join' }))
    }

    const shareUrl = `${window.location.origin}/play/${gameId}`

    // Captured pieces and material score
    const { whiteCaptured, blackCaptured } = getCapturedPieces(fen)
    const materialScore = getMaterialScore(whiteCaptured, blackCaptured)

    // Player names and captured pieces based on orientation
    const topPlayer = myColor === 'white' ? (black || 'waiting...') : white
    const bottomPlayer = myColor === 'white' ? white : (black || 'waiting...')
    const topCaptured = myColor === 'white' ? whiteCaptured : blackCaptured
    const bottomCaptured = myColor === 'white' ? blackCaptured : whiteCaptured
    // Your material lead in points (negative when the opponent is ahead)
    const myLead = materialAdvantage(fen) * (myColor === 'white' ? 1 : -1)
    const bottomAdvantage = myColor === 'white' ? materialScore : -materialScore

    // Clock display values based on board orientation
    const isDaily = timeMode === 'per_move'
    const topTime = myColor === 'white' ? displayBlackTime : displayWhiteTime
    const bottomTime = myColor === 'white' ? displayWhiteTime : displayBlackTime
    const isWhiteTurn = chess.turn() === 'w'
    const topIsActive = myColor === 'white' ? !isWhiteTurn : isWhiteTurn
    const bottomIsActive = myColor === 'white' ? isWhiteTurn : !isWhiteTurn

    // Format move list into pairs for display
    const movePairs: { num: number, white: string, black?: string }[] = []
    for (let i = 0; i < moveList.length; i += 2) {
        movePairs.push({
            num: Math.floor(i / 2) + 1,
            white: moveList[i],
            black: moveList[i + 1],
        })
    }

    // Tap a piece, then a square (phones); only on your turn
    const tap = useTapToMove(fen, onDrop, fen.split(' ')[1] === myColor[0])

    return (
        <div className="max-w-6xl mx-auto p-2 sm:p-4">
            {/* Side panel beside the board on wide screens, under it on phones */}
            <div className="flex flex-col lg:flex-row gap-4">
                <div>
                    {/* Top player bar + clock */}
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <PlayerBar name={topPlayer} elo={null} capturedPieces={topCaptured} advantage={-myLead} />
                            {bottomAdvantage < 0 && (
                                <span className="text-xs text-gray-400">+{Math.abs(bottomAdvantage)}</span>
                            )}
                        </div>
                        <ClockDisplay time={topTime} isActive={topIsActive} status={status} isDaily={isDaily} />
                    </div>

                    {/* Board */}
                    <div style={{ width: boardPx }}>
                        <Chessboard options={{
                            position: fen,
                            onPieceDrop: onDrop,
                            onSquareClick: tap.onSquareClick,
                            boardOrientation: myColor,
                            pieces: pieceSet,
                            darkSquareStyle: { backgroundColor: '#999' },
                            lightSquareStyle: { backgroundColor: '#ddd' },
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

                    {/* Bottom player bar + clock */}
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <PlayerBar name={bottomPlayer} elo={null} capturedPieces={bottomCaptured} advantage={myLead} />
                            <PieceSetMenu className="mr-3" />
                            {bottomAdvantage > 0 && (
                                <span className="text-xs text-gray-400">+{bottomAdvantage}</span>
                            )}
                        </div>
                        <ClockDisplay time={bottomTime} isActive={bottomIsActive} status={status} isDaily={isDaily} />
                    </div>
                </div>

                {/* Right panel */}
                <div className="flex-shrink-0 flex flex-col gap-2 bg-gray-900 text-white rounded-lg p-4 w-full lg:w-[250px]">
                    <p className="text-sm text-gray-500">
                        Status: {status}
                    </p>

                    {/* Move list */}
                    <div ref={moveListRef} className="flex-1 overflow-y-auto max-h-[500px] border rounded p-2 bg-gray-50 dark:bg-gray-800">
                        {movePairs.length === 0 && (
                            <p className="text-sm text-gray-400 text-center">No moves yet</p>
                        )}
                        {movePairs.map((pair) => (
                            <div key={pair.num} className="flex text-sm py-0.5">
                                <span className="w-8 text-gray-400">{pair.num}.</span>
                                <span className="flex-1">{pair.white}</span>
                                {pair.black && <span className="flex-1">{pair.black}</span>}
                            </div>
                        ))}
                    </div>

                    {/* Waiting / share link */}
                    {status === 'waiting' && !black && (
                        <div>
                            <p className="text-sm mb-2">Share this link:</p>
                            <div className="flex gap-1">
                                <input
                                    type="text"
                                    readOnly
                                    value={shareUrl}
                                    className="border rounded p-2 w-full text-sm"
                                    onClick={(e) => (e.target as HTMLInputElement).select()}
                                />
                                <button
                                    onClick={() => { navigator.clipboard.writeText(shareUrl) }}
                                    className="border rounded p-2 text-sm hover:bg-gray-100"
                                    title="Copy link"
                                >
                                    📋
                                </button>
                            </div>
                            <button
                                onClick={handleJoin}
                                className="mt-2 bg-blue-500 text-white rounded p-2 w-full"
                            >
                                Join Game
                            </button>
                        </div>
                    )}

                    {/* Resign button */}
                    {status === 'active' && (
                        <button
                            onClick={handleResign}
                            className="bg-red-500 text-white rounded p-2 w-full"
                        >
                            Resign
                        </button>
                    )}

                    {/* Game over */}
                    {(status === 'checkmate' || status === 'stalemate'
                        || status === 'resigned' || status === 'draw'
                        || status === 'timeout') && (
                        <p className="text-lg font-bold text-center">
                            Game Over
                        </p>
                    )}
                </div>
            </div>
        </div>
    )
}

export default LiveGameView
