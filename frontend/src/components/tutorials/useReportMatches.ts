import { useState, useEffect, useMemo } from 'react'
import { loadReportGames, gamesFor, matchAll, chosenReport, chooseReport } from '../../utils/tutorialRecommend'
import type { ReportGames, CourseMatch } from '../../utils/tutorialRecommend'
import type { TutorialCourse } from '../../utils/tutorialProgress'

// Your report games matched against the tutorial courses, for the tutorial pages.
// data: undefined while loading, null when logged out (or the reports couldn't load).
export function useReportMatches(courses: TutorialCourse[]) {
    const [data, setData] = useState<ReportGames | null | undefined>(undefined)
    const [reportId, setReportId] = useState<number | 'all'>(chosenReport())

    useEffect(() => {
        loadReportGames().then(setData)
    }, [])

    // A remembered report that has since been deleted falls back to all of them
    const effectiveId = data && reportId !== 'all' && !data.reports.some(r => r.id === reportId) ? 'all' : reportId

    const games = useMemo(() => (data ? gamesFor(data, effectiveId) : null), [data, effectiveId])
    const matches = useMemo<Record<string, CourseMatch> | null>(() => {
        if (!games || courses.length === 0) return null
        return matchAll(courses, games)
    }, [games, courses])

    function pick(id: number | 'all') {
        chooseReport(id)
        setReportId(id)
    }

    return { data, reportId: effectiveId, pick, matches, games }
}
