import { Link } from 'react-router-dom'
import type { ReportGames } from '../../utils/tutorialRecommend'

// "Based on: [All reports ▾]", or a prompt to log in / make a report
function ReportPicker({ data, reportId, pick }: {
    data: ReportGames | null | undefined
    reportId: number | 'all'
    pick: (id: number | 'all') => void
}) {
    if (data === undefined) return <p className="text-sm text-gray-500">Looking at your reports…</p>
    if (data === null) {
        return (
            <p className="text-sm text-gray-500">
                <Link to="/login" className="underline">Log in</Link> and make a report to get tutorials picked from your own games.
            </p>
        )
    }
    if (data.reports.length === 0) {
        return (
            <p className="text-sm text-gray-500">
                <Link to="/reports/create" className="underline">Make a report</Link> from your games to get tutorials picked for you.
            </p>
        )
    }
    return (
        <label className="text-sm text-gray-500">
            Based on{' '}
            <select
                value={String(reportId)}
                onChange={e => pick(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                className="border rounded px-1 py-0.5 bg-transparent dark:bg-gray-800"
            >
                <option value="all">all your reports</option>
                {data.reports.map(r => (
                    <option key={r.id} value={r.id}>{r.report_name || `Report ${r.id}`} ({r.player_name})</option>
                ))}
            </select>
        </label>
    )
}

export default ReportPicker
