import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Chessboard } from 'react-chessboard'
import { makePieceSet } from '../utils/chessHelpers'
import { loadCourses, loadProgress, statusOf, lineKey, dueLines, finalFen } from '../utils/tutorialProgress'
import type { TutorialCourse } from '../utils/tutorialProgress'

// Opening tutorials: one card per course, with how many lines are learned and due
function TutorialIndex() {
    const navigate = useNavigate()
    const [courses, setCourses] = useState<TutorialCourse[]>([])
    const [error, setError] = useState(false)

    useEffect(() => {
        loadCourses().then(setCourses).catch(() => setError(true))
    }, [])

    if (error) return <div className="p-8">Couldn't load the tutorials.</div>

    const progress = loadProgress()
    const due = dueLines(courses)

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

            <div className="flex flex-wrap gap-4">
                {courses.map(course => {
                    const statuses = course.lines.map(l => statusOf(progress[lineKey(course.id, l.id)]))
                    const learned = statuses.filter(s => s !== 'new').length
                    const dueHere = statuses.filter(s => s === 'due').length
                    return (
                        <div
                            key={course.id}
                            onClick={() => navigate(`/tutorials/${course.id}`)}
                            className="cursor-pointer w-64 border rounded p-3 hover:bg-gray-100 dark:hover:bg-gray-700"
                        >
                            <div className="w-58 h-58 mb-2">
                                <Chessboard options={{
                                    position: finalFen(course.lines[0]),
                                    pieces: makePieceSet('monarchy', 'webp'),
                                    darkSquareStyle: { backgroundColor: '#999' },
                                    lightSquareStyle: { backgroundColor: '#ddd' },
                                    boardOrientation: course.side,
                                    allowDragging: false,
                                    showNotation: false,
                                }} />
                            </div>
                            <p className="font-bold">{course.name}</p>
                            <p className="text-xs text-gray-400 mb-2">
                                As {course.side} · {course.lines.length} lines
                            </p>
                            <div className="h-2 rounded bg-gray-200 dark:bg-gray-600 overflow-hidden mb-1">
                                <div className="h-full bg-blue-500" style={{ width: `${(learned / course.lines.length) * 100}%` }} />
                            </div>
                            <p className="text-xs text-gray-500">
                                {learned} of {course.lines.length} learned{dueHere > 0 ? ` · ${dueHere} due` : ''}
                            </p>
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
