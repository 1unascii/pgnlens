import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Recommendation } from '../../utils/tutorialRecommend'

const STATUS_NOTE = { new: 'not learned yet', due: 'due for review', learning: 'learning', mastered: 'mastered' }
const SHOWN = 2       // lines shown per course before "Show more"

// One course's recommended lines, best first: the top few, the rest behind "Show more"
function RecommendedCourse({ recs }: { recs: Recommendation[] }) {
    const navigate = useNavigate()
    const [open, setOpen] = useState(false)
    const course = recs[0].course
    const shown = open ? recs : recs.slice(0, SHOWN)

    return (
        <div className="border-t pt-3 first:border-t-0 first:pt-0">
            <p className="font-bold mb-1">
                <span onClick={() => navigate(`/tutorials/${course.id}`)} className="cursor-pointer hover:underline">{course.name}</span>
                <span className="ml-2 text-xs font-normal text-gray-400">as {course.side}</span>
            </p>
            <div className="flex flex-col gap-2">
                {shown.map(r => {
                    const path = `/tutorials/${course.id}/${r.line.id}`
                    return (
                        <div key={r.line.id} className="flex flex-wrap items-center gap-3 pl-3 border-l-2 border-gray-200 dark:border-gray-600">
                            <div className="flex-1 min-w-64">
                                <p className="font-semibold">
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
            {recs.length > SHOWN && (
                <button onClick={() => setOpen(!open)} className="mt-1 text-sm text-blue-600 dark:text-blue-400 hover:underline">
                    {open ? 'Show fewer' : `Show ${recs.length - SHOWN} more ${course.name} line${recs.length - SHOWN === 1 ? '' : 's'}`}
                </button>
            )}
        </div>
    )
}

export default RecommendedCourse
