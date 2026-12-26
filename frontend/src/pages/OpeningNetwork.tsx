import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react'
import MiniBoard from '../components/openingnetwork/MiniBoard'
import PlayPositionButton from '../components/shared/PlayPositionButton'
import {
    buildNeighbors,
    filterByOutcome,
    limitNeighbors,
    networkUrl,
    outcomeBadge,
    OUTCOME_STYLES,
    RELATION_STYLES,
} from '../utils/openingNetwork'
import type { NetworkNeighbor, NetworkNodeData, OutcomeFilter, Relation } from '../utils/openingNetwork'

const OUTCOME_FILTERS: { value: OutcomeFilter, label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'gambit', label: 'Gambits' },
    { value: 'temporary', label: 'Temporary' },
    { value: 'tactic', label: 'Tactics' },
]

interface Edge {
    x1: number
    y1: number
    x2: number
    y2: number
    color: string
}

// Opening network explorer. Starts with the starting position. Clicking a
// thumbnail opens a new row under it with all its relatives (children,
// transpositions, same-idea openings, siblings). Only one thumbnail per row
// can be open, so opening one branch closes the others at that level.
function OpeningNetwork() {
    // API responses by position key, fetched only when a node is opened
    const [cache, setCache] = useState<Record<string, NetworkNodeData>>({})
    const [rootKey, setRootKey] = useState<string | null>(null)
    // Keys of the open thumbnail on each row: path[0] is the root
    const [path, setPath] = useState<string[]>([])
    // Rows where the user clicked "+N more"
    const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set())
    const [loadingKey, setLoadingKey] = useState<string | null>(null)
    const [error, setError] = useState('')
    const [searchTerm, setSearchTerm] = useState('')
    // Filters the same-idea thumbnails by how the sacrifice turned out
    const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('all')

    const containerRef = useRef<HTMLDivElement>(null)
    const cardRefs = useRef<Map<string, HTMLElement>>(new Map())
    const [edges, setEdges] = useState<Edge[]>([])

    async function fetchNode(params: { fen?: string, name?: string }) {
        const response = await fetch(networkUrl(params))
        if (!response.ok) {
            const body = await response.json().catch(() => ({}))
            throw new Error(body.detail || 'Could not load the opening network')
        }
        return await response.json() as NetworkNodeData
    }

    // Load the starting position
    useEffect(() => {
        fetchNode({})
            .then(data => {
                setCache(previous => ({ ...previous, [data.node.key]: data }))
                setRootKey(data.node.key)
            })
            .catch(err => setError(err.message))
    }, [])

    async function openNode(rowIndex: number, neighbor: NetworkNeighbor) {
        const key = neighbor.summary.key
        setError('')

        // Clicking the open thumbnail again closes its branch
        if (path[rowIndex] === key) {
            setPath(path.slice(0, rowIndex))
            return
        }

        if (!cache[key]) {
            setLoadingKey(key)
            try {
                const data = await fetchNode({ fen: neighbor.summary.fen })
                setCache(previous => ({ ...previous, [key]: data }))
            } catch (err) {
                setError((err as Error).message)
                setLoadingKey(null)
                return
            }
            setLoadingKey(null)
        }

        // Accordion: everything below this row closes
        setPath([...path.slice(0, rowIndex), key])
        setExpandedRows(previous => new Set([...previous].filter(row => row <= rowIndex)))
    }

    // Jump straight to an opening by name and open the whole path to it
    async function jumpToOpening(event: React.FormEvent) {
        event.preventDefault()
        if (!searchTerm.trim()) return
        setError('')
        try {
            const target = await fetchNode({ name: searchTerm })
            const loaded: Record<string, NetworkNodeData> = { [target.node.key]: target }
            const missing = target.lineage.filter(step => !cache[step.key])
            const steps = await Promise.all(missing.map(step => fetchNode({ fen: step.fen })))
            for (const step of steps) loaded[step.node.key] = step
            setCache(previous => ({ ...previous, ...loaded }))
            setPath([...target.lineage.map(step => step.key), target.node.key])
            setExpandedRows(new Set())
        } catch (err) {
            setError((err as Error).message)
        }
    }

    // Row 0 is the root alone. Row N holds the relatives of path[N-1].
    const rows: { neighbors: NetworkNeighbor[], parentKey: string | null }[] = []
    if (rootKey && cache[rootKey]) {
        rows.push({
            neighbors: [{ summary: cache[rootKey].node, relation: 'child', detail: '' }],
            parentKey: null,
        })
        for (const key of path) {
            if (!cache[key]) break
            rows.push({ neighbors: filterByOutcome(buildNeighbors(cache[key]), outcomeFilter), parentKey: key })
        }
    }

    // Draw SVG edges from each open thumbnail to the row below it
    const measureEdges = useCallback(() => {
        const container = containerRef.current
        if (!container) return
        const origin = container.getBoundingClientRect()
        const newEdges: Edge[] = []
        cardRefs.current.forEach((element, refKey) => {
            const [rowText, relation, parentKey] = refKey.split('|')
            const row = Number(rowText)
            // "open" refs are only edge starting points
            if (row === 0 || relation === 'open' || !parentKey) return
            const parent = cardRefs.current.get(`${row - 1}|open|${parentKey}`)
            if (!parent) return
            const from = parent.getBoundingClientRect()
            const to = element.getBoundingClientRect()
            newEdges.push({
                x1: from.left + from.width / 2 - origin.left,
                y1: from.bottom - origin.top,
                x2: to.left + to.width / 2 - origin.left,
                y2: to.top - origin.top,
                color: RELATION_STYLES[relation as Relation]?.color ?? '#999',
            })
        })
        setEdges(newEdges)
    }, [])

    useLayoutEffect(() => {
        measureEdges()
    }, [path, cache, expandedRows, rootKey, outcomeFilter, measureEdges])

    useEffect(() => {
        window.addEventListener('resize', measureEdges)
        return () => window.removeEventListener('resize', measureEdges)
    }, [measureEdges])

    function setCardRef(refKey: string, element: HTMLElement | null) {
        if (element) cardRefs.current.set(refKey, element)
        else cardRefs.current.delete(refKey)
    }

    return (
        <div className="max-w-7xl mx-auto p-8">
            <h1 className="text-2xl font-bold mb-2">Opening Network</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                Click a position to see its relatives. Opening a branch closes the others on that row.
            </p>

            <form onSubmit={jumpToOpening} className="flex gap-2 mb-4">
                <input
                    type="text"
                    placeholder="Jump to an opening, e.g. Scotch Gambit"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="border rounded p-2 w-80 bg-white dark:bg-gray-800"
                />
                <button type="submit" className="border rounded px-3 hover:bg-gray-100 dark:hover:bg-gray-700">
                    Go
                </button>
                {path.length > 0 && (
                    <button
                        type="button"
                        onClick={() => { setPath([]); setExpandedRows(new Set()) }}
                        className="border rounded px-3 hover:bg-gray-100 dark:hover:bg-gray-700"
                    >
                        Collapse all
                    </button>
                )}
            </form>

            {/* Legend: edge color = outline color = relation type */}
            <div className="flex flex-wrap gap-4 mb-6 text-xs" aria-label="legend">
                {Object.entries(RELATION_STYLES).map(([relation, style]) => (
                    <span key={relation} className="flex items-center gap-1.5">
                        <span style={{ width: 24, height: 0, borderTop: `3px solid ${style.color}` }} />
                        <span
                            style={{ width: 12, height: 12, border: `3px solid ${style.color}`, borderRadius: 3 }}
                        />
                        {style.label}
                    </span>
                ))}
            </div>

            {/* Sacrifice outcome filter and badge key (theme thumbnails only) */}
            <div className="flex flex-wrap items-center gap-2 mb-6 text-xs">
                <span className="font-semibold">Sacrifices:</span>
                {OUTCOME_FILTERS.map(option => (
                    <button
                        key={option.value}
                        onClick={() => setOutcomeFilter(option.value)}
                        aria-pressed={outcomeFilter === option.value}
                        className={`border rounded px-2 py-0.5 ${outcomeFilter === option.value
                            ? 'bg-purple-600 text-white border-purple-600'
                            : 'hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                    >
                        {option.label}
                    </button>
                ))}
                <span className="text-gray-500 dark:text-gray-400 ml-2">
                    {Object.entries(OUTCOME_STYLES).map(([outcome, style]) => (
                        <span key={outcome} className="mr-3 inline-flex items-center gap-1">
                            <span style={{
                                width: 12, height: 12, borderRadius: 3,
                                border: `3px ${style.borderStyle} ${RELATION_STYLES.theme.color}`,
                            }} />
                            {style.label}: {style.description}
                        </span>
                    ))}
                </span>
            </div>

            {error && <p className="text-red-500 mb-4">{error}</p>}
            {!rootKey && !error && <p>Loading...</p>}

            <div ref={containerRef} className="relative">
                <svg
                    className="absolute inset-0 pointer-events-none"
                    width="100%"
                    height="100%"
                    style={{ zIndex: 0, overflow: 'visible' }}
                >
                    {edges.map((edge, index) => (
                        <path
                            key={index}
                            d={`M ${edge.x1} ${edge.y1} C ${edge.x1} ${(edge.y1 + edge.y2) / 2}, ${edge.x2} ${(edge.y1 + edge.y2) / 2}, ${edge.x2} ${edge.y2}`}
                            stroke={edge.color}
                            strokeWidth={2}
                            fill="none"
                            opacity={0.7}
                        />
                    ))}
                </svg>

                {rows.map((row, rowIndex) => {
                    const openKey = path[rowIndex] ?? null
                    const { visible, hidden } = limitNeighbors(
                        row.neighbors, expandedRows.has(rowIndex), openKey,
                    )
                    const parentData = row.parentKey ? cache[row.parentKey] : null
                    return (
                        <div key={`${rowIndex}-${row.parentKey}`} className="mb-12 relative">
                            {parentData && (
                                <div className="text-xs text-gray-500 dark:text-gray-400 mb-2">
                                    Relatives of <span className="font-semibold">{parentData.node.label}</span>
                                    {' '}·{' '}
                                    <PlayPositionButton
                                        from={{
                                            moves: parentData.node.moves ? parentData.node.moves.split(/\s+/) : [],
                                            fen: parentData.node.fen,
                                            title: parentData.node.label,
                                        }}
                                        className="ml-1 align-middle"
                                    />
                                    {parentData.themes.length > 0 && (
                                        <span>
                                            {' '}· families:{' '}
                                            {parentData.themes.map(link => (
                                                <span
                                                    key={`${link.theme}-${link.family}-${link.via}`}
                                                    title={link.description}
                                                    className="inline-block rounded px-1.5 mr-1"
                                                    style={{ border: `1px solid ${RELATION_STYLES.theme.color}` }}
                                                >
                                                    {link.family || link.label}
                                                    {link.via ? ` (${link.via})` : ''}
                                                    {link.outcome ? ` · ${outcomeBadge(link.outcome, link.regain_plies)}` : ''}
                                                </span>
                                            ))}
                                        </span>
                                    )}
                                </div>
                            )}
                            {row.neighbors.length === 0 && (
                                <p className="text-sm text-gray-400">No relatives in the network.</p>
                            )}
                            <div className="flex flex-wrap justify-center gap-4">
                                {visible.map(neighbor => {
                                    const isOpen = neighbor.summary.key === openKey
                                    const style = RELATION_STYLES[neighbor.relation]
                                    const refKey = isOpen
                                        ? `${rowIndex}|open|${neighbor.summary.key}`
                                        : `${rowIndex}|${neighbor.relation}|${row.parentKey ?? ''}|${neighbor.summary.key}`
                                    return (
                                        <button
                                            key={neighbor.summary.key}
                                            ref={(element) => {
                                                setCardRef(refKey, element)
                                                // The open card is also a target for the edge from the row above
                                                if (isOpen && rowIndex > 0) {
                                                    setCardRef(
                                                        `${rowIndex}|${neighbor.relation}|${row.parentKey ?? ''}|${neighbor.summary.key}`,
                                                        element,
                                                    )
                                                }
                                            }}
                                            onClick={() => openNode(rowIndex, neighbor)}
                                            title={`${neighbor.summary.label}\n${neighbor.summary.moves}\n${neighbor.detail}`}
                                            className={`relative z-10 w-32 p-1.5 rounded text-left
                                                        bg-white dark:bg-gray-900
                                                        hover:bg-gray-100 dark:hover:bg-gray-700
                                                        ${isOpen ? 'shadow-lg' : ''}`}
                                            style={{
                                                border: `${isOpen ? 4 : 3}px ${neighbor.outcome
                                                    ? OUTCOME_STYLES[neighbor.outcome].borderStyle
                                                    : 'solid'} ${rowIndex === 0 ? '#6b7280' : style.color}`,
                                                opacity: loadingKey === neighbor.summary.key ? 0.5 : 1,
                                            }}
                                        >
                                            <div className="flex justify-center mb-1 relative">
                                                <MiniBoard fen={neighbor.summary.fen} size={112} />
                                                {neighbor.outcome && (
                                                    <span
                                                        data-testid="outcome-badge"
                                                        className="absolute top-0.5 left-0.5 rounded px-1 text-[10px] font-semibold text-white"
                                                        style={{ backgroundColor: RELATION_STYLES.theme.color }}
                                                    >
                                                        {outcomeBadge(neighbor.outcome, neighbor.regainPlies)}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs font-bold leading-tight line-clamp-2">
                                                {neighbor.summary.label}
                                            </p>
                                            <p className="text-xs text-gray-400 truncate">
                                                {neighbor.summary.eco}
                                                {neighbor.summary.move ? ` · ${neighbor.summary.move}` : ''}
                                                {neighbor.relation === 'theme' ? ` · ${neighbor.detail}` : ''}
                                            </p>
                                        </button>
                                    )
                                })}
                                {hidden > 0 && (
                                    <button
                                        onClick={() => setExpandedRows(new Set([...expandedRows, rowIndex]))}
                                        className="relative z-10 w-32 rounded border border-dashed text-sm
                                                   bg-white dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-700"
                                    >
                                        +{hidden} more
                                    </button>
                                )}
                                {hidden === 0 && expandedRows.has(rowIndex) && (
                                    <button
                                        onClick={() => setExpandedRows(new Set([...expandedRows].filter(r => r !== rowIndex)))}
                                        className="relative z-10 w-32 rounded border border-dashed text-sm
                                                   bg-white dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-700"
                                    >
                                        Show fewer
                                    </button>
                                )}
                            </div>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}

export default OpeningNetwork
