import { useState, useEffect, useRef, useMemo } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import playSound from '../utils/playSound'
import { usePieceSet } from '../utils/usePieceSet'
import CheckmateOverlay from '../components/shared/CheckmateOverlay'
import PlayPositionButton from '../components/shared/PlayPositionButton'
import PieceSetMenu from '../components/shared/PieceSetMenu'
import CapturedPieces from '../components/shared/CapturedPieces'
import EvalBar from '../components/gameview/EvalBar'
import { useEvalBarSetting, useLiveEval } from '../components/openingview/useLiveEval'
import { useBoardSize } from '../components/shared/useBoardSize'
import {
    loadCourses, dueLines, lineKey, isLearnerMove, recordLearned, recordPractice, daysUntil, nextToTrain, soonestDue,
} from '../utils/tutorialProgress'
import type { TutorialCourse, TutorialLine } from '../utils/tutorialProgress'
import { useTapToMove } from '../components/shared/useTapToMove'

type Mode = 'learn' | 'practice'
interface Item { course: TutorialCourse, line: TutorialLine }

const OPPONENT_DELAY_MS = 600
const HINT_AFTER_MISSES = 2
const BOARD_PX = 768            // full size, as on every board; smaller on phones (useBoardSize)

const modeFrom = (value: string | null): Mode => (value === 'practice' ? 'practice' : 'learn')

// SAN without check and mate marks, so "Bb5+" and "Bb5" compare equal
const bare = (san: string) => san.replace(/[+#]/g, '')

// The position after the first `ply` moves of a line, where the last one went, and a king in check
function positionAt(moves: TutorialLine['moves'], ply: number) {
    const chess = new Chess()
    let last: { from: string, to: string } | null = null
    for (const [san] of moves.slice(0, ply)) {
        const m = chess.move(san)
        last = { from: m.from, to: m.to }
    }
    const king = chess.isCheck()
        ? chess.board().flat().find(sq => sq && sq.type === 'k' && sq.color === chess.turn())?.square ?? null
        : null
    return { fen: chess.fen(), lastMove: last, checkSquare: king, mate: chess.isCheckmate() }
}

function soundFor(san: string, captured: boolean, check: boolean) {
    playSound(san.startsWith('O-O') ? 'Castle' : captured ? 'Capture' : 'Move', check)
}

// "Next review in N days" for when a course has nothing left to train
function restMessage(courses: TutorialCourse[]): string {
    const soonest = soonestDue(courses)
    const days = soonest === null ? 0 : daysUntil(soonest)
    return `You know every line here and nothing is due. Next review ${days <= 0 ? 'later today' : `in ${days} day${days === 1 ? '' : 's'}`}.`
}

// Learn a line (each of your moves shown with an arrow and explained) or practise it from memory.
//   /tutorials/:courseId/:lineId?mode=learn|practice   one line you picked
//   /tutorials/:courseId/train                         lines fed to you: due ones first, then the next new
//                                                      one (learned, then practised straight away)
//   /tutorials/review                                  every due line in every course, in turn
function TutorialBoard({ train = false }: { train?: boolean }) {
    const { courseId, lineId } = useParams()
    const [search, setSearch] = useSearchParams()
    const navigate = useNavigate()
    const reviewing = !courseId

    const [queue, setQueue] = useState<Item[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [at, setAt] = useState(0)                       // which line of the queue
    const [run, setRun] = useState(0)                     // bumped by "Again": a fresh run of the same line
    const [trainMode, setTrainMode] = useState<Mode>('learn')
    const [rest, setRest] = useState<string | null>(null) // training: nothing left to do
    const mode: Mode = train ? trainMode : reviewing ? 'practice' : modeFrom(search.get('mode'))

    // Training: pick what comes next from the progress so far
    function trainNext(course: TutorialCourse) {
        const next = nextToTrain([course])
        if (!next) {
            setRest(restMessage([course]))
            return
        }
        setQueue([{ course: next.course, line: next.line }])
        setTrainMode(next.mode)
        setRun(r => r + 1)
    }

    // The line (or the review queue, or the first line to train)
    useEffect(() => {
        loadCourses().then(all => {
            if (reviewing) {
                setQueue(dueLines(all))
                return
            }
            const course = all.find(c => c.id === courseId)
            if (train) {
                if (course) trainNext(course)
                else setError('No such course.')
                return
            }
            const line = course?.lines.find(l => l.id === lineId)
            if (!course || !line) setError('No such line.')
            else setQueue([{ course, line }])
        }).catch(() => setError("Couldn't load the tutorials."))
    }, [courseId, lineId, reviewing, train])

    if (error) return <div className="p-8">{error}</div>
    if (rest) {
        return (
            <div className="max-w-4xl mx-auto p-8">
                <p className="mb-4">{rest}</p>
                <button onClick={() => navigate(`/tutorials/${courseId}`)} className="border rounded px-4 py-2">Back to the course</button>
            </div>
        )
    }
    if (!queue) return <div className="p-8">Loading...</div>
    if (queue.length === 0) {
        return (
            <div className="max-w-4xl mx-auto p-8">
                <p className="mb-4">Nothing is due for review. Come back later, or learn a new line.</p>
                <button onClick={() => navigate('/tutorials')} className="border rounded px-4 py-2">Back to tutorials</button>
            </div>
        )
    }
    const item = queue[at]
    if (!item) return null

    const lines = item.course.lines
    const nextInCourse = lines[lines.findIndex(l => l.id === item.line.id) + 1]

    let next: LineRunProps['next']
    if (train) {
        // Just learned it: practise it from memory now. Otherwise on to whatever is next.
        next = mode === 'learn'
            ? { label: 'Continue: practise it', go: () => { setTrainMode('practice'); setRun(r => r + 1) } }
            : { label: 'Continue', go: () => trainNext(item.course) }
    } else if (reviewing) {
        next = at + 1 < queue.length ? { label: 'Next line', go: () => setAt(a => a + 1) } : { label: 'Review finished', go: () => navigate('/tutorials') }
    } else {
        next = nextInCourse ? { label: `Next line: ${nextInCourse.name}`, go: () => navigate(`/tutorials/${item.course.id}/${nextInCourse.id}?mode=learn`) } : null
    }

    return (
        <div className="max-w-6xl mx-auto p-4">
            <button
                onClick={() => navigate(reviewing ? '/tutorials' : `/tutorials/${item.course.id}`)}
                className="mb-4 text-sm hover:underline"
            >
                ← {reviewing ? 'All tutorials' : item.course.name}
            </button>
            <p className="font-bold">{item.course.name}: {item.line.name}</p>
            <p className="text-xs text-gray-400 mb-3">
                {reviewing ? `Review ${at + 1} of ${queue.length} · ` : ''}
                {train ? `Training · ${mode === 'learn' ? 'new line' : 'from memory'} · ` : ''}
                You play {item.course.side}
            </p>

            {/* keyed: a new line, mode or "Again" starts from the first move */}
            <LineRun
                key={`${lineKey(item.course.id, item.line.id)}-${mode}-${run}`}
                item={item}
                mode={mode}
                fixedMode={reviewing || train}
                onMode={m => setSearch({ mode: m }, { replace: true })}
                onAgain={() => setRun(r => r + 1)}
                next={next}
            />
        </div>
    )
}

interface LineRunProps {
    item: Item
    mode: Mode
    fixedMode: boolean                                     // review and training choose the mode themselves
    onMode: (mode: Mode) => void
    onAgain: () => void
    next: { label: string, go: () => void } | null
}

// One run through a line, from the first move to the last
function LineRun({ item, mode, fixedMode, onMode, onAgain, next }: LineRunProps) {
    const pieceSet = usePieceSet()
    const moves = item.line.moves
    const side = item.course.side
    const [ply, setPly] = useState(0)                     // how many moves of the line have been played
    const [mistakes, setMistakes] = useState(0)           // wrong tries in this run
    const [missesHere, setMissesHere] = useState(0)       // wrong tries on the current move
    const [wrongSquare, setWrongSquare] = useState<string | null>(null)
    const [nextReviewDays, setNextReviewDays] = useState<number | null>(null)
    // Looking back through the moves played: how many of them the board shows (null = the live position)
    const [view, setView] = useState<number | null>(null)
    const logRef = useRef<HTMLDivElement>(null)

    // The live position (where the line has got to) and the one on the board, which differ while looking back
    const live = useMemo(() => positionAt(moves, ply), [moves, ply])
    const viewing = view !== null && view < ply
    const shown = useMemo(() => (viewing ? positionAt(moves, view) : live), [moves, view, viewing, live])
    // Optional eval bar, for the position on the board (also when you've stepped back)
    const [showEval, toggleEval] = useEvalBarSetting('tutorialEvalBar')
    const { centipawns: liveEval } = useLiveEval(shown.fen, showEval)
    const boardPx = useBoardSize(BOARD_PX, { evalBar: showEval, sidePanel: 340 })
    const fen = live.fen
    const { lastMove, checkSquare, mate } = shown

    const done = ply >= moves.length
    const yourTurn = !done && !viewing && isLearnerMove(ply, side)
    const tap = useTapToMove(fen, onDrop, yourTurn)

    // Step through the moves played; going forward stops at the live position
    function goTo(n: number) {
        const clamped = Math.max(0, Math.min(n, ply))
        setView(clamped >= ply ? null : clamped)
    }
    const shownPly = viewing ? view : ply

    useEffect(() => {
        function onKey(e: KeyboardEvent) {
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
            if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(shownPly - 1) }
            else if (e.key === 'ArrowRight') { e.preventDefault(); goTo(shownPly + 1) }
            else if (e.key === 'Home') { e.preventDefault(); goTo(0) }
            else if (e.key === 'End') { e.preventDefault(); goTo(ply) }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    })
    const expected = done ? undefined : moves[ply][0]

    // The line's last move played: record the run (learned, or practised with this many mistakes)
    function finish(totalMistakes: number) {
        const key = lineKey(item.course.id, item.line.id)
        if (mode === 'learn') recordLearned(key)
        else setNextReviewDays(daysUntil(recordPractice(key, totalMistakes).due))
    }

    // The opponent's moves play themselves (waiting while you look back)
    useEffect(() => {
        if (done || viewing || isLearnerMove(ply, side) || !expected) return
        const timer = setTimeout(() => {
            const chess = new Chess(fen)
            const m = chess.move(expected)
            soundFor(m.san, !!m.captured, chess.isCheck())
            setPly(p => p + 1)
            if (ply + 1 >= moves.length) finish(mistakes)
        }, OPPONENT_DELAY_MS)
        return () => clearTimeout(timer)
    })

    // Keep the newest note in view (or the one being looked at)
    useEffect(() => {
        const log = logRef.current
        if (!log) return
        const current = viewing ? log.querySelector<HTMLElement>(`[data-ply="${view - 1}"]`) : null
        if (current) current.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        else log.scrollTo({ top: log.scrollHeight, behavior: 'smooth' })
    }, [ply, view, viewing])

    function onDrop({ sourceSquare, targetSquare }: { sourceSquare: string, targetSquare: string | null }): boolean {
        if (!targetSquare || !yourTurn || !expected) return false
        const chess = new Chess(fen)
        let m
        try {
            m = chess.move({ from: sourceSquare, to: targetSquare, promotion: 'q' })
        } catch {
            return false                                   // not a legal move: the piece just goes back
        }
        if (bare(m.san) !== bare(expected)) {
            playSound('Error')
            setMistakes(x => x + 1)
            setMissesHere(x => x + 1)
            setWrongSquare(targetSquare)
            setTimeout(() => setWrongSquare(null), 600)
            return false
        }
        soundFor(m.san, !!m.captured, chess.isCheck())
        setMissesHere(0)
        setPly(p => p + 1)
        if (ply + 1 >= moves.length) finish(mistakes)
        return true
    }

    // The arrow for your move: always while learning, after two misses while practising
    let arrow: { from: string, to: string } | null = null
    if (yourTurn && expected && (mode === 'learn' || missesHere >= HINT_AFTER_MISSES)) {
        const m = new Chess(fen).move(expected)
        arrow = { from: m.from, to: m.to }
    }
    const nextNote = yourTurn && mode === 'learn' ? moves[ply][1] : ''
    const navButton = 'border rounded px-3 py-1 font-mono disabled:opacity-40 enabled:hover:bg-gray-100 dark:enabled:hover:bg-gray-700'

    // Moves played so far, with their notes
    const played = moves.slice(0, ply).map(([san, note], i) => ({
        label: `${Math.floor(i / 2) + 1}.${i % 2 === 0 ? '' : '..'} ${san}`, note, yours: isLearnerMove(i, side),
    }))

    const button = 'border rounded px-3 py-1'
    const primary = `${button} bg-blue-500 text-white border-blue-500`

    return (
        // items-start: the board keeps its own height when the panel beside it grows.
        // The panel is beside the board on wide screens, under it on phones.
        <div className="flex flex-col lg:flex-row gap-4 items-start">
            {/* Screen flash on checkmate (as in the opening trainer) */}
            {mate && !viewing && (
                <div className="fixed inset-0 bg-red-500/40 z-50 pointer-events-none"
                     style={{ animation: 'checkmateFlash 2s ease-out forwards' }} />
            )}

            <div className="shrink-0">
            {/* The pieces each side has taken, as in a game: your opponent's above, yours below */}
            <div className="h-7 flex items-center" style={{ paddingLeft: showEval ? 48 : 0 }}>
                <CapturedPieces fen={shown.fen} side={side === 'white' ? 'black' : 'white'} />
            </div>
            <div className="flex gap-2">
            {showEval && <EvalBar centipawns={liveEval} orientation={side} height={boardPx} />}
            <div style={{ width: boardPx, height: boardPx }} className="shrink-0 relative">
                <Chessboard options={{
                    position: shown.fen,
                    onPieceDrop: onDrop,
                    onSquareClick: tap.onSquareClick,
                    boardOrientation: side,
                    allowDragging: yourTurn,
                    pieces: pieceSet,
                    darkSquareStyle: { backgroundColor: '#999' },
                    lightSquareStyle: { backgroundColor: '#ddd' },
                    squareStyles: {
                        ...(lastMove ? {
                            [lastMove.from]: { backgroundColor: 'rgba(255, 215, 0, 0.35)' },
                            [lastMove.to]: { backgroundColor: 'rgba(255, 215, 0, 0.45)' },
                        } : {}),
                        ...(wrongSquare ? { [wrongSquare]: { backgroundColor: 'rgba(255, 0, 0, 0.45)' } } : {}),
                        // Check: the king wiggles on red. Checkmate: it pulses.
                        ...(checkSquare ? {
                            [checkSquare]: mate
                                ? { animation: 'kingPulse 2.5s ease-in-out infinite' }
                                : { backgroundColor: 'rgba(255, 0, 0, 0.5)', animation: 'king-wiggle 0.4s ease-in-out' },
                        } : {}),
                        ...tap.squareStyles,
                    },
                    arrows: arrow ? [{ startSquare: arrow.from, endSquare: arrow.to, color: 'rgba(34, 197, 94, 0.8)' }] : [],
                }} />
                {mate && !viewing && checkSquare && <CheckmateOverlay square={checkSquare} orientation={side} boardPx={boardPx} />}
            </div>
            </div>
            <div className="h-7 flex items-center" style={{ paddingLeft: showEval ? 48 : 0 }}>
                <CapturedPieces fen={shown.fen} side={side} />
            </div>
            </div>

            <div className="flex-1 flex flex-col gap-3 min-w-0">
                {/* Learn / Practice */}
                {!fixedMode && (
                    <div className="flex gap-2">
                        {(['learn', 'practice'] as Mode[]).map(m => (
                            <button key={m} onClick={() => onMode(m)}
                                    className={`${button} capitalize ${mode === m ? 'bg-blue-500 text-white border-blue-500' : 'hover:bg-gray-100 dark:hover:bg-gray-700'}`}>
                                {m}
                            </button>
                        ))}
                    </div>
                )}

                {/* What to do now */}
                <div className="border rounded p-3 min-h-24">
                    {viewing ? (
                        <>
                            <p className="font-semibold mb-1">
                                {view === 0 ? 'Looking at the starting position' : `Looking back at ${played[view - 1].label}`}
                            </p>
                            <p className="text-sm text-gray-500">
                                Use ▶ or → to step forward, or ⏭ to go back to {done ? 'the end of the line' : 'where you are'}.
                            </p>
                        </>
                    ) : done ? (
                        <>
                            <p className="font-semibold mb-1">Line complete</p>
                            {mode === 'learn' ? (
                                <p className="text-sm">Now practise it from memory.</p>
                            ) : mistakes === 0 ? (
                                <p className="text-sm">No mistakes. Next review in {nextReviewDays} day{nextReviewDays === 1 ? '' : 's'}.</p>
                            ) : (
                                <p className="text-sm">{mistakes} mistake{mistakes === 1 ? '' : 's'}. This line comes back tomorrow.</p>
                            )}
                            <div className="flex flex-wrap gap-2 mt-3">
                                {mode === 'learn' && !fixedMode && <button onClick={() => onMode('practice')} className={primary}>Practice</button>}
                                {next && fixedMode && <button onClick={next.go} className={primary}>{next.label}</button>}
                                <button onClick={onAgain} className={button}>Again</button>
                                {next && !fixedMode && <button onClick={next.go} className={button}>{next.label}</button>}
                            </div>
                        </>
                    ) : yourTurn ? (
                        <>
                            <p className="font-semibold mb-1">
                                {mode === 'learn' ? 'Your move: play the move shown.' : 'Your move.'}
                            </p>
                            {nextNote && <p className="text-sm">{nextNote}</p>}
                            {mode === 'practice' && missesHere > 0 && (
                                <p className="text-sm text-red-500">
                                    {missesHere >= HINT_AFTER_MISSES ? 'The arrow shows the move.' : 'Not that one. Try again.'}
                                </p>
                            )}
                        </>
                    ) : (
                        <p className="text-sm text-gray-500">Opponent to move...</p>
                    )}
                </div>

                {/* Step back and forward through the moves played (← → keys too) */}
                <div className="flex flex-wrap items-center gap-2">
                    <button onClick={() => goTo(0)} disabled={shownPly === 0} className={navButton} title="First move (Home)">⏮</button>
                    <button onClick={() => goTo(shownPly - 1)} disabled={shownPly === 0} className={navButton} title="Back (←)">◀</button>
                    <button onClick={() => goTo(shownPly + 1)} disabled={!viewing} className={navButton} title="Forward (→)">▶</button>
                    <button onClick={() => goTo(ply)} disabled={!viewing} className={navButton} title="Back to where you are (End)">⏭</button>
                    <label className="text-sm flex items-center gap-2 cursor-pointer ml-2">
                        <input type="checkbox" checked={showEval} onChange={toggleEval} />
                        Show eval bar
                    </label>
                </div>

                {/* The line so far, with the notes */}
                <div ref={logRef} className="border rounded p-3 overflow-y-auto" style={{ maxHeight: Math.max(240, boardPx - 200) }}>
                    {played.length === 0 && <p className="text-sm text-gray-500">The moves and notes appear here.</p>}
                    {played.map((m, i) => (
                        <div
                            key={i}
                            data-ply={i}
                            onClick={() => goTo(i + 1)}
                            className={`mb-2 rounded px-1 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 ${
                                i === shownPly - 1 ? 'bg-yellow-100 dark:bg-yellow-900/40' : ''}`}
                        >
                            <span className={`font-mono text-sm font-semibold ${m.yours ? 'text-blue-600 dark:text-blue-400' : ''}`}>{m.label}</span>
                            {m.note && <p className="text-sm">{m.note}</p>}
                        </div>
                    ))}
                </div>

                {/* Piece set, and play on vs Stockfish, under the moves */}
                <div className="flex flex-wrap items-center gap-2">
                    <PieceSetMenu />
                    {/* Play on from the position on the board, as your side */}
                    <PlayPositionButton
                        from={{
                            moves: moves.slice(0, shownPly).map(([san]) => san),
                            fen: shown.fen,
                            side,
                            title: `${item.course.name}: ${item.line.name}${shownPly > 0 ? `, after ${played[shownPly - 1].label}` : ''}`,
                        }}
                    />
                </div>

                {mode === 'practice' && !done && <p className="text-xs text-gray-500">Mistakes this run: {mistakes}</p>}
            </div>
        </div>
    )
}

export default TutorialBoard
