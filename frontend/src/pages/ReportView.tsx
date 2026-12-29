import { useState, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import { FaArrowLeft } from 'react-icons/fa'
import type { Report, GameCardData } from '../types'
import SortButtons from '../components/reportview/SortButtons'
import PaginationControls from '../components/reportview/PaginationControls'
import OpeningLineCard from '../components/reportview/OpeningLineCard'
import OpeningFamilyCard from '../components/reportview/OpeningFamilyCard'
import OpeningBarChart from '../components/reportview/OpeningBarChart'
import StatCard from '../components/reportview/StatCard'
import GameCard from '../components/reportview/GameCard'
import filterSortPaginate from '../utils/filterSortPaginate'
import authHeaders from '../utils/authHeaders'
import SaveReportsPrompt from '../components/shared/SaveReportsPrompt'


function ReportView() {

    // useParams() reads the :id from the URL (e.g. /reports/3 gives id = "3")
    const { id } = useParams()
    // report holds the fetched report data, starts as null until the API responds
    const [report, setReport] = useState<Report | null>(null)
    const [missing, setMissing] = useState(false)
    // sortBy controls how the bar chart is ordered — by total games or by win rate
    const [sortBy, setSortBy] = useState({ 
        barChart: 'total' as 'total' | 'win_rate',
        weakLines: 'total' as 'total' | 'win_rate',
        allOpenings: 'total' as 'total' | 'win_rate',
    })

    // sortDirection controls the direction of the sort (asc or desc)
    const [sortDirection, setSortDirection] = useState({
        barChart: 'asc' as 'asc' | 'desc',
        weakLines: 'asc' as 'asc' | 'desc',
        allOpenings: 'asc' as 'asc' | 'desc',
    })

    
    function handleSortChange(
        section: 'barChart' | 'weakLines' | 'allOpenings',
        value: 'total' | 'win_rate'
    ) {
        setSortBy({ ...sortBy, [section]: value })
        if (section === 'weakLines' && value === 'win_rate') {
            setSortDirection({ ...sortDirection, [section]: 'asc' })
        } else {
            setSortDirection({ ...sortDirection, [section]: 'desc' })
        }
    }

    function toggleDirection(section: 'barChart' | 'weakLines' | 'allOpenings') {
        setSortDirection({
            ...sortDirection,
            [section]: sortDirection[section] === 'desc' ? 'asc' : 'desc'
        })
    }

    // Pagination controls for the weak lines section
    const [currentPage, setCurrentPage] = useState({
        weakLines: 0,
        allOpenings: 0,
    })
    const linesPerPage = 5
    const [minimumGames, setMinimumGames] = useState(1)
    const [openingSearch, setOpeningSearch] = useState('')
    const [expandedFamily, setExpandedFamily] = useState<string | null>(null)
    const [expandedLine, setExpandedLine] = useState<string | null>(null)
    const [gameCards, setGameCards] = useState<GameCardData[]>([])

    // Colors for the bar chart — each opening gets a different color.
    // Cycles back to the start if there are more openings than colors.
    function generateChartColors(count: number): string[] {
        const colors: string[] = []
        for (let i = 0; i < count; i++) {
            const hue = (i * 360) / count
            colors.push(`hsl(${hue}, 70%, 55%)`)
        }
        return colors
    }
  
    const CHART_COLORS = generateChartColors(15)

    // Fetch the report data from the API when the component mounts.
    // The [id] dependency means this re-runs if the URL id changes.
    useEffect(() => {
        const headers = authHeaders()
    
        fetch(`/api/reports/${id}/`, { headers })
            .then(async response => {
                setMissing(!response.ok)
                if (response.ok) setReport(await response.json())
            })
    
        fetch(`/api/games/?report=${id}`, { headers })
            .then(async response => { if (response.ok) setGameCards(await response.json()) })
    }, [id])

    const handleLineCardClick = (line: string) => {
        setExpandedLine(expandedLine === line ? null : line)
    }

    const [colorFilter, setColorFilter] = useState<'all' | 'white' | 'black'>('all')

    if (missing) return <div className="p-8">This report isn't one of yours. <Link to="/reports" className="underline">Your reports</Link></div>

    // Show loading text until the API response arrives
    if (!report) return <div>Loading...</div>

    let reportStats
    if (colorFilter === 'white') {
        reportStats = report.player_is_white_stats
    } else if (colorFilter === 'black') {
        reportStats = report.player_is_black_stats
    } else {
        reportStats = report.all_games_stats
    }

    let filteredGameCards = gameCards
    if (colorFilter === 'white') {
        filteredGameCards = gameCards.filter(game => game.white_player === report.player_name)
    } else if (colorFilter === 'black') {
        filteredGameCards = gameCards.filter(game => game.black_player === report.player_name)
    }

    // Recalculate summary stats based on minimum games filter
    const filteredFamilies = Object.entries(reportStats.opening_family_stats)
        .filter(([, stats]) => stats.total >= minimumGames)

    const filteredTotalGames = filteredFamilies.reduce((sum, [, stats]) => sum + stats.total, 0)
    const filteredWins = filteredFamilies.reduce((sum, [, stats]) => sum + stats.wins, 0)
    const filteredWinRate = filteredTotalGames > 0
        ? Math.round((filteredWins / filteredTotalGames) * 1000) / 10
        : 0
    const filteredOpeningCount = filteredFamilies.length

    // The API returns opening_family_stats as an object like:
    //   { "Sicilian Defense": { wins: 10, losses: 5, draws: 2, total: 17, win_rate: 58.8 }, ... }
    // recharts needs an array of objects, so we convert it with Object.entries().
    // Each entry becomes { name: "Sicilian Defense", wins: 10, ..., fill: "#4f46e5" }.
    // Then we sort by whichever column the user picked (total games or win rate).
    const openingFamilyBarChartData = filterSortPaginate(
        reportStats.opening_family_stats, {
            minimumGames,
            sortField: sortBy.barChart,
            sortDirection: sortDirection.barChart,
            page: 0,
            perPage: Infinity,
        }
    ).map(([name, stats], index) => ({
        name,
        ...stats,
        fill: CHART_COLORS[index % CHART_COLORS.length]
    }))

    // Render the report view
    return (
        <div className="max-w-6xl mx-auto p-4">

            <SaveReportsPrompt>This report lasts for this session only.</SaveReportsPrompt>

            {/* Filter by the minimum number of games played for that opening family or line */}
            <div className="flex items-center gap-6 mb-4">
                <label>Min games:</label>
                <input
                    type="number"
                    min={1}
                    value={minimumGames}
                    onChange={(e) => {
                        setMinimumGames(Number(e.target.value))
                        setCurrentPage({ weakLines: 0, allOpenings: 0 })
                    }}
                    className="border rounded p-1 w-16"
                />

                {/* Player color */}
                <select
                value={colorFilter}
                onChange={(e) => {
                    setColorFilter(e.target.value as 'all' | 'white' | 'black')
                    setCurrentPage({ weakLines: 0, allOpenings: 0 })
                }}
                className="border rounded p-1 bg-white text-black"
            >
                <option value="all">All Games</option>
                <option value="white">Playing White</option>
                <option value="black">Playing Black</option>
                </select>
            </div>

            {/* Header — report name on the left, back arrow link on the right */}
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-2xl font-bold">{report.report_name}</h1>
                <Link to="/reports"><FaArrowLeft /> Back</Link>
            </div>

            {/* Output */}
            {/* Stat cards — three summary numbers in a row */}
            <div className="grid grid-cols-3 gap-4 mb-6">
                <StatCard label="Total Games" value={filteredTotalGames} />
                <StatCard label="Win Rate" value={`${filteredWinRate}%`} />
                <StatCard label="Openings" value={filteredOpeningCount} />
            </div>

            
            <div className="mb-6">
                <div className="flex justify-between items-center mb-2">
                <h2 className="text-lg font-bold">Opening Performance</h2>

                {/* SORT BY GAMES OR WIN RATE */}
                <SortButtons
                    sortBy={sortBy.barChart}
                    onChange={(value) => handleSortChange('barChart', value)}
                    direction={sortDirection.barChart}
                    onDirectionToggle={() => toggleDirection('barChart')}
                />
                </div>

                {/* BAR CHART */}
                <OpeningBarChart data={openingFamilyBarChartData} />

            </div>

            {/* OPENING FAMILIES*/}
            <div className="mb-6">
                
                <div className="flex justify-between items-center mb-2">
                <h2 className="text-lg font-bold">All Openings</h2>
                
                {/* SORT #1 - GAMES | WIN RATE  - OPENING FAMILIES */}
                <SortButtons
                    sortBy={sortBy.allOpenings}
                    onChange={(value) => handleSortChange('allOpenings', value)}
                    direction={sortDirection.allOpenings}
                    onDirectionToggle={() => toggleDirection('allOpenings')}
                />

                </div>

                <input
                    type="text"
                    placeholder="Search openings..."
                    value={openingSearch}
                    onChange={(e) => {
                        setOpeningSearch(e.target.value)
                        setCurrentPage({ ...currentPage, allOpenings: 0 })
                    }}
                    className="border rounded p-1 w-full mb-2 bg-white dark:bg-gray-800"
                />

                {/* CARDS #1 - OPENING FAMILIES */}
                <div className="space-y-4">
                    {filterSortPaginate(
                            reportStats.opening_family_stats, {
                                minimumGames,
                                sortField: sortBy.allOpenings,
                                sortDirection: sortDirection.allOpenings,
                                page: currentPage.allOpenings,
                                perPage: linesPerPage,
                                searchTerm: openingSearch,
                            }
                        )
                        .map(([name, stats]) => (
                            <OpeningFamilyCard
                                key={name}
                                name={name}
                                stats={stats}
                                isExpanded={expandedFamily === name}
                                onToggle={() => setExpandedFamily(expandedFamily === name ? null : name)}
                                reportStats={reportStats}
                                gameCards={filteredGameCards}
                                expandedLine={expandedLine}
                                onLineToggle={(lineName) => setExpandedLine(expandedLine === lineName ? null : lineName)}
                                playerName={report.player_name}
                            />
                        ))
                    }
                </div>

                {/* PAGINATION #1 - OPENING FAMILIES */}
                <PaginationControls
                    currentPage={currentPage.allOpenings}
                    totalItems={Object.entries(reportStats.opening_family_stats)
                        .filter(([name, s]) => s.total >= minimumGames
                            && (!openingSearch || name.toLowerCase().includes(openingSearch.toLowerCase()))
                        ).length}
                    itemsPerPage={linesPerPage}
                    onChange={(page) => setCurrentPage({ ...currentPage, allOpenings: page })}
                />

            </div>

            {/* LINES THAT NEED PRACTICE */}
            <div className="mb-6">
                
                <div className="flex justify-between items-center mb-2">
                <h2 className="text-lg font-bold">Lines That Need Practice</h2>
                
                    {/* SORT #2 - GAMES | WIN RATE - LINES THAT NEED PRACTICE */}
                    <SortButtons
                        sortBy={sortBy.weakLines}
                        onChange={(value) => handleSortChange('weakLines', value)}
                        direction={sortDirection.weakLines}
                        onDirectionToggle={() => toggleDirection('weakLines')}
                    />

                </div>

                {/* CARDS #2 - LINES THAT NEED PRACTICE */}
                <div className="space-y-4">
                    {filterSortPaginate(
                        reportStats.opening_line_stats, {
                            minimumGames,
                            sortField: sortBy.weakLines,
                            sortDirection: sortDirection.weakLines,
                            page: currentPage.weakLines,
                            perPage: linesPerPage,
                            winRateCap: 50,
                        }
                    )
                        .map(([name, stats]) => (
                            <div key={name}>
                                <div onClick={() => handleLineCardClick(name)} className="cursor-pointer">
                                    <OpeningLineCard name={name} stats={stats} />
                                </div>
                                {expandedLine === name && (
                                    <div className="mt-2 ml-4 flex flex-wrap gap-3">
                                        {filteredGameCards
                                            .filter(game => game.opening_line === name)
                                            .map(game => (
                                                <GameCard key={game.id} game={game} playerName={report.player_name} />
                                            ))
                                        }
                                    </div>
                                )}
                            </div>
                        ))
                    }
                </div>

                {/* PAGINATION #2 - LINES THAT NEED PRACTICE */}
                <PaginationControls
                    currentPage={currentPage.weakLines}
                    totalItems={Object.values(reportStats.opening_line_stats)
                        .filter(s => s.win_rate < 50 && s.total >= minimumGames).length}
                    itemsPerPage={linesPerPage}
                    onChange={(page) => setCurrentPage({ ...currentPage, weakLines: page })}
                />

            </div>   

        </div>
    )

}
export default ReportView    