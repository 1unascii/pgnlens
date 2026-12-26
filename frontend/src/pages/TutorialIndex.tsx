import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Chessboard } from 'react-chessboard'
import { usePieceSet } from '../utils/usePieceSet'
import { loadCourses, loadProgress, statusOf, lineKey, dueLines, finalFen } from '../utils/tutorialProgress'
import type { TutorialCourse } from '../utils/tutorialProgress'
import { recommend } from '../utils/tutorialRecommend'
import { useReportMatches } from '../components/tutorials/useReportMatches'
import ReportPicker from '../components/tutorials/ReportPicker'

const STATUS_NOTE = { new: 'not learned yet', due: 'due for review', learning: 'learning', mastered: 'mastered' }

// Opening tutorials: one card per course, with how many lines are learned and due
function TutorialIndex() {
    const pieceSet = usePieceSet()
    const navigate = useNavigate()
    const [courses, setCourses] = useState<TutorialCourse[]>([])
    const [error, setError] = useState(false)

    useEffect(() => {
        loadCourses().then(setCourses).catch(() => setError(true))
    }, [])

    const { data, reportId, pick, matches } = useReportMatches(courses)

    if (error) return <div className="p-8">Couldn't load the tutorials.</div>

    const progress = loadProgress()
    const due = dueLines(courses)
    const recs = matches ? recommend(courses, matches).slice(0, 5) : []
    const recommendedCourses = new Set(recs.slice(0, 3).map(r => r.course.id))

    return (
        <div className="max-w-7xl mx-auto p-8">
            <h1 className="text-2xl font-bold mb-2">Opening Tutorials</h1>
            <p className="text-sm text-gray-500 mb-6">
                Learn a line move by move with explanations, then practise it from memory.
                Lines you play cleanly come back less often; lines you miss come back tomorrow.
            </p>

            <button
                onClick={() => navigate('/tutorials/review')}
                disabled={due.length === 0}
                className="mb-6 border rounded px-4 py-2 font-semibold
                           enabled:hover:bg-gray-100 dark:enabled:hover:bg-gray-700 disabled:opacity-50"
            >
                {due.length > 0 ? `Review due lines (${due.length})` : 'Nothing due for review'}
            </button>

            {/* Recommended from your reports: the lines your games reach, worst-played first */}
            <div className="mb-6 border rounded p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                    <h2 className="text-lg font-bold">Recommended from your games</h2>
                    <ReportPicker data={data} reportId={reportId} pick={pick} />
                </div>
                {matches && recs.length === 0 && (
                    <p className="text-sm text-gray-500">
                        None of these games reach the openings these courses cover yet.
                    </p>
                )}
                <div className="flex flex-col gap-2">
                    {recs.map(r => {
                        const path = `/tutorials/${r.course.id}/${r.line.id}`
                        return (
                            <div key={`${r.course.id}/${r.line.id}`} className="flex flex-wrap items-center gap-3 border-t pt-2 first:border-t-0 first:pt-0">
                                <div className="flex-1 min-w-64">
                                    <p className="font-semibold">
                                        <span
                                            onClick={() => navigate(`/tutorials/${r.course.id}`)}
                                            className="cursor-pointer hover:underline"
                                        >{r.course.name}</span>
                                        <span className="text-gray-400"> · </span>
                                        {r.line.name}
                                        <span className="ml-2 text-xs font-normal text-gray-400">({STATUS_NOTE[r.status]})</span>
                                    </p>
                                    <p className="text-xs text-gray-500">{r.reason}</p>
                                </div>
                                <button
                                    onClick={() => navigate(`${path}?mode=learn`)}
                                    className={`rounded px-3 py-1 font-semibold ${r.status === 'new'
                                        ? 'bg-blue-500 text-white hover:bg-blue-600'
                                        : 'border hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                                >
                                    Learn
                                </button>
                                <button
                                    onClick={() => navigate(`${path}?mode=practice`)}
                                    className={`rounded px-3 py-1 font-semibold ${r.status !== 'new'
                                        ? 'bg-blue-500 text-white hover:bg-blue-600'
                                        : 'border hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                                >
                                    Practice
                                </button>
                            </div>
                        )
                    })}
                </div>
            </div>

            <div className="flex flex-wrap gap-4">
                {courses.map(course => {
                    const statuses = course.lines.map(l => statusOf(progress[lineKey(course.id, l.id)]))
                    const learned = statuses.filter(s => s !== 'new').length
                    const dueHere = statuses.filter(s => s === 'due').length
                    const mine = matches?.[course.id]
                    return (
                        <div
                            key={course.id}
                            onClick={() => navigate(`/tutorials/${course.id}`)}
                            className="cursor-pointer w-64 border rounded p-3 hover:bg-gray-100 dark:hover:bg-gray-700"
                        >
                            <div className="w-58 h-58 mb-2">
                                <Chessboard options={{
                                    position: finalFen(course.lines[0]),
                                    pieces: pieceSet,
                                    darkSquareStyle: { backgroundColor: '#999' },
                                    lightSquareStyle: { backgroundColor: '#ddd' },
                                    boardOrientation: course.side,
                                    allowDragging: false,
                                    showNotation: false,
                                }} />
                            </div>
                            <p className="font-bold">
                                {course.name}
                                {recommendedCourses.has(course.id) && (
                                    <span className="ml-2 align-middle text-xs font-semibold rounded px-2 py-0.5 bg-amber-200 text-amber-900">
                                        Recommended
                                    </span>
                                )}
                            </p>
                            <p className="text-xs text-gray-400 mb-2">
                                As {course.side} · {course.lines.length} lines
                            </p>
                            <div className="h-2 rounded bg-gray-200 dark:bg-gray-600 overflow-hidden mb-1">
                                <div className="h-full bg-blue-500" style={{ width: `${(learned / course.lines.length) * 100}%` }} />
                            </div>
                            <p className="text-xs text-gray-500">
                                {learned} of {course.lines.length} learned{dueHere > 0 ? ` · ${dueHere} due` : ''}
                            </p>
                            {mine && mine.games > 0 && (
                                <p className="text-xs text-gray-500">
                                    In {mine.games} of your games ({mine.wins}W {mine.losses}L {mine.draws}D)
                                </p>
                            )}
                            {/* Train: the lines are fed to you (the card itself opens the line list) */}
                            <button
                                onClick={e => { e.stopPropagation(); navigate(`/tutorials/${course.id}/train`) }}
                                className="mt-2 w-full rounded py-1 bg-blue-500 text-white font-semibold hover:bg-blue-600"
                            >
                                Train
                            </button>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}

export default TutorialIndex
