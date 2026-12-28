import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Chessboard } from 'react-chessboard'
import { usePieceSet } from '../utils/usePieceSet'
import OpeningLineScroller from '../components/openingindex/OpeningLineScroller'

interface OpeningLine {
    fen: string
    eco: string
    moves: string
}

interface OpeningFamily {
    lines: Record<string, OpeningLine>
}

const CARD_PX = 160     // an opening card's width (its board is 18px less: padding and border)
const GAP_PX = 12

function OpeningIndex() {
    const pieceSet = usePieceSet()
    const navigate = useNavigate()
    const [openings, setOpenings] = useState<Record<string, OpeningFamily>>({})
    const [expandedFamily, setExpandedFamily] = useState<string | null>(null)
    const [searchTerm, setSearchTerm] = useState('')
    const rowsPerPage = 5
    const [visibleRows, setVisibleRows] = useState(rowsPerPage)
    const gridRef = useRef<HTMLDivElement>(null)
    const [columnsPerRow, setColumnsPerRow] = useState(5)
    const [cardPx, setCardPx] = useState(CARD_PX)

    useEffect(() => {
        fetch('/data/openings.json', { cache: 'no-cache' })
            .then(response => response.json())
            .then(data => setOpenings(data))
    }, [])

    // Measure how many cards fit per row
    useEffect(() => {
        function measure() {
            if (gridRef.current) {
                const width = gridRef.current.clientWidth
                const cardWidth = CARD_PX + GAP_PX
                const tolerance = cardWidth * 0.25 // squeeze the cards a little before dropping a column
                // At least two to a row (a phone fits two smaller cards rather than one with a gap)
                const columns = Math.max(2, Math.floor((width + tolerance) / cardWidth))
                setColumnsPerRow(columns)
                // Cards share the row out exactly: on a phone two fill it, and on a wider screen
                // they shrink a little rather than the last one being cut off
                const share = Math.floor((width - GAP_PX * (columns - 1)) / columns)
                setCardPx(columns === 2 ? share : Math.min(CARD_PX, share))
            }
        }
        measure()
        window.addEventListener('resize', measure)
        return () => window.removeEventListener('resize', measure)
    }, [])

    const contentWidth = columnsPerRow * cardPx + (columnsPerRow - 1) * GAP_PX


    function startPractice(familyName: string, lineName: string) {
        navigate(`/practice/board/${encodeURIComponent(familyName)}/${encodeURIComponent(lineName)}`)
    }

    return (
        <div className="max-w-7xl mx-auto p-4 sm:p-8">
            <h1 className="text-2xl font-bold mb-4">Practice Openings</h1>

            {/* Search filter */}
            <input
                type="text"
                placeholder="Search openings..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setVisibleRows(rowsPerPage) }}
                className="border rounded p-2 mb-4"
                style={{ width: contentWidth }}
            />

            {/* Opening families — chunked into rows with accordion between rows */}
            <div ref={gridRef}>
                {(() => {
                    const filtered = Object.entries(openings)
                        .filter(([name]) => name.toLowerCase().includes(searchTerm.toLowerCase()))
                        .slice(0, visibleRows * columnsPerRow)

                    // Find which row the expanded family is in
                    const expandedIndex = filtered.findIndex(([name]) => name === expandedFamily)
                    const result: React.ReactNode[] = []

                    for (let i = 0; i < filtered.length; i += columnsPerRow) {
                        const rowItems = filtered.slice(i, i + columnsPerRow)

                        result.push(
                            <div key={`row-${i}`} className="flex flex-nowrap gap-3 mb-3 overflow-hidden">
                                {rowItems.map(([familyName, family]) => (
                                    <div
                                        key={familyName}
                                        onClick={() => setExpandedFamily(
                                            expandedFamily === familyName ? null : familyName
                                        )}
                                        style={{ width: cardPx }}
                                        className={`cursor-pointer shrink-0 border rounded p-2
                                                    hover:bg-gray-100 dark:hover:bg-gray-700
                                                    ${expandedFamily === familyName ? 'ring-2 ring-blue-500' : ''}`}
                                    >
                                        <div className="mb-1" style={{ width: cardPx - 18, height: cardPx - 18 }}>
                                            <Chessboard options={{
                                                position: Object.values(family.lines)[0].fen,
                                                pieces: pieceSet,
                                                darkSquareStyle: { backgroundColor: '#999' },
                                                lightSquareStyle: { backgroundColor: '#ddd' },
                                                boardOrientation: Object.values(family.lines)[0].fen.split(' ')[1] === 'w' ? 'black' : 'white',
                                                allowDragging: false,
                                                showNotation: false,
                                            }} />
                                        </div>
                                        <p className="text-xs font-bold truncate">{familyName}</p>
                                        <p className="text-xs text-gray-400">
                                            {Object.keys(family.lines).length} lines
                                        </p>
                                    </div>
                                ))}
                            </div>
                        )

                        // Insert accordion after the row that contains the expanded family
                        if (expandedFamily && i + columnsPerRow > expandedIndex && i <= expandedIndex && openings[expandedFamily]) {
                            result.push(
                                <OpeningLineScroller
                                    key="accordion"
                                    lines={openings[expandedFamily].lines}
                                    onLineClick={(lineName) => startPractice(expandedFamily!, lineName)}
                                />
                            )
                        }
                    }

                    return result
                })()}
            </div>

            {/* Load more button */}
            {visibleRows * columnsPerRow < Object.entries(openings).filter(([name]) =>
                name.toLowerCase().includes(searchTerm.toLowerCase())
            ).length && (
                <button
                    onClick={() => setVisibleRows(prev => prev + rowsPerPage)}
                    className="mt-4 border rounded p-3 hover:bg-gray-100 dark:hover:bg-gray-700"
                    style={{ width: contentWidth }}
                >
                    Load more
                </button>
            )}
        </div>
    )
}

export default OpeningIndex