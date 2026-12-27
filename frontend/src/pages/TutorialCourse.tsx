import { useState, useEffect, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { loadCourses, loadProgress, statusOf, lineKey, daysUntil } from '../utils/tutorialProgress'
import type { TutorialCourse as Course, LineStatus } from '../utils/tutorialProgress'
import { recommend, describeLine, moveLabel } from '../utils/tutorialRecommend'
import { useReportMatches } from '../components/tutorials/useReportMatches'
import ReportPicker from '../components/tutorials/ReportPicker'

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
    const [courses, setCourses] = useState<Course[] | null | undefined>(undefined)

    useEffect(() => {
        loadCourses()
            .then(all => setCourses(all))
            .catch(() => setCourses(null))
    }, [])

    const course = courses === undefined ? undefined : courses?.find(c => c.id === courseId) ?? null
    // Matched against every course, so a game another course fits better isn't counted here
    const courseList = useMemo(() => courses ?? [], [courses])
    const { data, reportId, pick, matches } = useReportMatches(courseList)

    if (course === undefined) return <div className="p-8">Loading...</div>
    if (course === null) return <div className="p-8">No such course.</div>

    const progress = loadProgress()
    const mine = matches?.[course.id]
    // The top few lines worth working on, from your games
    const recommended = new Set(
        matches ? recommend([course], matches).slice(0, 3).map(r => r.line.id) : []
    )

    return (
        <div className="max-w-4xl mx-auto p-8">
            <button onClick={() => navigate('/tutorials')} className="mb-4 text-sm hover:underline">
                ← All tutorials
            </button>
            <h1 className="text-2xl font-bold">{course.name}</h1>
            <p className="text-xs text-gray-400 mb-2">You play {course.side}</p>
            <p className="mb-4">{course.about}</p>
            <div className="mb-4 text-sm">
                <ReportPicker data={data} reportId={reportId} pick={pick} />
                {mine && (
                    <p className="text-gray-500">
                        {mine.games > 0
                            ? `You reached this opening as ${course.side} in ${mine.games} games (${mine.wins}W ${mine.losses}L ${mine.draws}D).`
                            : `None of these games reach this opening as ${course.side}.`}
                    </p>
                )}
            </div>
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
                    const m = mine?.lines[line.id]
                    return (
                        <div key={line.id} className={`flex items-center gap-3 border rounded p-3 ${recommended.has(line.id) ? 'border-amber-400' : ''}`}>
                            <span className="text-gray-400 w-6">{i + 1}.</span>
                            <div className="flex-1">
                                <p className="font-semibold">{line.name}</p>
                                <p className="text-xs text-gray-500">
                                    {Math.ceil(line.moves.length / 2)} moves
                                    {p && p.practised > 0 && status !== 'due' ? ` · next review in ${daysUntil(p.due)} day${daysUntil(p.due) === 1 ? '' : 's'}` : ''}
                                </p>
                                {m && (
                                    <p className="text-xs text-gray-500">
                                        {describeLine(m)}
                                        {m.deviations.length > 1 && (
                                            <span className="block">
                                                Also: {m.deviations.slice(1, 4).map(d =>
                                                    `${moveLabel(d.ply, d.played)} for ${moveLabel(d.ply, d.expected)}${d.count > 1 ? ` (${d.count}×)` : ''}`
                                                ).join(', ')}
                                            </span>
                                        )}
                                    </p>
                                )}
                            </div>
                            {recommended.has(line.id) && (
                                <span className="text-xs font-semibold rounded px-2 py-1 bg-amber-200 text-amber-900">
                                    Recommended
                                </span>
                            )}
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
