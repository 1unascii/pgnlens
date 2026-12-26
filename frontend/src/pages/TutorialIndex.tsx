import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Chessboard } from 'react-chessboard'
import { usePieceSet } from '../utils/usePieceSet'
import { loadCourses, loadProgress, statusOf, lineKey, dueLines, finalFen } from '../utils/tutorialProgress'
import type { TutorialCourse } from '../utils/tutorialProgress'
import { recommend, courseCategory, uncoveredOpenings, CATEGORY_ORDER } from '../utils/tutorialRecommend'
import type { Recommendation } from '../utils/tutorialRecommend'
import TutorialFilters from '../components/tutorials/TutorialFilters'
import type { Filters } from '../components/tutorials/TutorialFilters'
import RecommendedCourse from '../components/tutorials/RecommendedCourse'
import UncoveredOpenings from '../components/tutorials/UncoveredOpenings'
import { useReportMatches } from '../components/tutorials/useReportMatches'
import ReportPicker from '../components/tutorials/ReportPicker'

const FILTERS_KEY = 'tutorialFilters'

function loadFilters(): Filters {
    try {
        const saved = JSON.parse(localStorage.getItem(FILTERS_KEY) || 'null')
        if (saved && typeof saved.side === 'string' && typeof saved.category === 'string') return saved
    } catch {
        // nothing saved
    }
    return { side: 'all', category: 'all' }
}

const COURSES_RECOMMENDED = 4      // courses in the recommendations, each with its best lines

// Opening tutorials: one card per course, with how many lines are learned and due
function TutorialIndex() {
    const pieceSet = usePieceSet()
    const navigate = useNavigate()
    const [courses, setCourses] = useState<TutorialCourse[]>([])
    const [error, setError] = useState(false)

    useEffect(() => {
        loadCourses().then(setCourses).catch(() => setError(true))
    }, [])

    const { data, reportId, pick, matches, games } = useReportMatches(courses)

    // Both colours and all openings, or narrowed to one; remembered in this browser
    const [filters, setFiltersState] = useState<Filters>(loadFilters)
    function setFilters(next: Filters) {
        setFiltersState(next)
        try { localStorage.setItem(FILTERS_KEY, JSON.stringify(next)) } catch { /* not saved */ }
    }
    const fits = (side: string, category: string) =>
        (filters.side === 'all' || filters.side === side) && (filters.category === 'all' || filters.category === category)

    const uncovered = useMemo(() => (games ? uncoveredOpenings(courses, games) : []), [courses, games])

    if (error) return <div className="p-8">Couldn't load the tutorials.</div>

    const progress = loadProgress()
    const due = dueLines(courses)
    // Recommended lines grouped by course, best course first, so one big course can't
    // crowd out the rest
    const recs = matches ? recommend(courses, matches).filter(r => fits(r.course.side, courseCategory(r.course))) : []
    const byCourse: Recommendation[][] = []
    for (const r of recs) {
        const group = byCourse.find(g => g[0].course.id === r.course.id)
        if (group) group.push(r)
        else byCourse.push([r])
    }
    const recommendedGroups = byCourse.slice(0, COURSES_RECOMMENDED)
    const recommendedCourses = new Set(recommendedGroups.map(g => g[0].course.id))
    const shownCourses = courses.filter(c => fits(c.side, courseCategory(c)))
    const shownUncovered = uncovered.filter(o => fits(o.side, o.category))
    const categories = CATEGORY_ORDER.filter(c =>
        courses.some(course => courseCategory(course) === c) || uncovered.some(o => o.category === c))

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

            <TutorialFilters filters={filters} categories={categories} onChange={setFilters} />

            {/* Recommended from your reports: the lines your games reach, worst-played first,
                grouped by course */}
            <div className="mb-6 border rounded p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                    <h2 className="text-lg font-bold">Recommended from your games</h2>
                    <ReportPicker data={data} reportId={reportId} pick={pick} />
                </div>
                {matches && recommendedGroups.length === 0 && (
                    <p className="text-sm text-gray-500">
                        {filters.side === 'all' && filters.category === 'all'
                            ? 'None of these games reach the openings these courses cover yet.'
                            : 'None of these games reach a course with these filters.'}
                    </p>
                )}
                <div className="flex flex-col gap-3">
                    {recommendedGroups.map(group => <RecommendedCourse key={group[0].course.id} recs={group} />)}
                </div>
            </div>

            <UncoveredOpenings openings={shownUncovered} />

            {shownCourses.length === 0 && <p className="text-sm text-gray-500">No courses with these filters yet.</p>}
            <div className="flex flex-wrap gap-4">
                {shownCourses.map(course => {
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
                                As {course.side} · {courseCategory(course)} · {course.lines.length} lines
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
