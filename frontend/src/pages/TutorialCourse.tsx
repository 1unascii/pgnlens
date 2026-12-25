import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { loadCourses, loadProgress, statusOf, lineKey, daysUntil } from '../utils/tutorialProgress'
import type { TutorialCourse as Course, LineStatus } from '../utils/tutorialProgress'

const STATUS_LABEL: Record<LineStatus, string> = {
    new: 'New',
    due: 'Due',
    learning: 'Learning',
    mastered: 'Mastered',
}

const STATUS_STYLE: Record<LineStatus, string> = {
    new: 'bg-gray-200 text-gray-700 dark:bg-gray-600 dark:text-gray-100',
    due: 'bg-orange-200 text-orange-900',
    learning: 'bg-blue-200 text-blue-900',
    mastered: 'bg-green-200 text-green-900',
}

// One course: its lines, each with Learn and Practice
function TutorialCourse() {
    const { courseId } = useParams()
    const navigate = useNavigate()
    const [course, setCourse] = useState<Course | null | undefined>(undefined)

    useEffect(() => {
        loadCourses()
            .then(all => setCourse(all.find(c => c.id === courseId) ?? null))
            .catch(() => setCourse(null))
    }, [courseId])

    if (course === undefined) return <div className="p-8">Loading...</div>
    if (course === null) return <div className="p-8">No such course.</div>

    const progress = loadProgress()

    return (
        <div className="max-w-4xl mx-auto p-8">
            <button onClick={() => navigate('/tutorials')} className="mb-4 text-sm hover:underline">
                ← All tutorials
            </button>
            <h1 className="text-2xl font-bold">{course.name}</h1>
            <p className="text-xs text-gray-400 mb-2">You play {course.side}</p>
            <p className="mb-4">{course.about}</p>
            <button
                onClick={() => navigate(`/tutorials/${course.id}/train`)}
                className="mb-2 rounded px-5 py-2 bg-blue-500 text-white font-semibold hover:bg-blue-600"
            >
                Train
            </button>
            <p className="text-xs text-gray-500 mb-6">
                Feeds you the lines: anything due for review first, then the next new line to learn and play back from memory.
                Or pick a line below.
            </p>

            <div className="flex flex-col gap-2">
                {course.lines.map((line, i) => {
                    const p = progress[lineKey(course.id, line.id)]
                    const status = statusOf(p)
                    const path = `/tutorials/${course.id}/${line.id}`
                    return (
                        <div key={line.id} className="flex items-center gap-3 border rounded p-3">
                            <span className="text-gray-400 w-6">{i + 1}.</span>
                            <div className="flex-1">
                                <p className="font-semibold">{line.name}</p>
                                <p className="text-xs text-gray-500">
                                    {Math.ceil(line.moves.length / 2)} moves
                                    {p && p.practised > 0 && status !== 'due' ? ` · next review in ${daysUntil(p.due)} day${daysUntil(p.due) === 1 ? '' : 's'}` : ''}
                                </p>
                            </div>
                            <span className={`text-xs font-semibold rounded px-2 py-1 ${STATUS_STYLE[status]}`}>
                                {STATUS_LABEL[status]}
                            </span>
                            <button
                                onClick={() => navigate(`${path}?mode=learn`)}
                                className="border rounded px-3 py-1 hover:bg-gray-100 dark:hover:bg-gray-700"
                            >
                                Learn
                            </button>
                            <button
                                onClick={() => navigate(`${path}?mode=practice`)}
                                className="border rounded px-3 py-1 hover:bg-gray-100 dark:hover:bg-gray-700"
                            >
                                Practice
                            </button>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}

export default TutorialCourse
