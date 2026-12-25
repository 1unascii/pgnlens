// Types and helpers for the opening network page.
// The data comes from GET /api/opening-network/ (backend/game_analyzer/opening_network.py).

export interface NetworkSummary {
    key: string
    fen: string
    label: string
    named: boolean
    eco: string
    moves: string
    move?: string
}

// How a sacrifice turned out, from counting material over the ECO lines
export type Outcome = 'gambit' | 'temporary' | 'tactic' | 'unclear'

export interface ThemeRelative extends NetworkSummary {
    side: string
    family: string
    via: string
    san: string
    captured_by: string | null
    outcome: Outcome | null
    regain_plies: number | null
    same_via: boolean
    curated: boolean
}

// Members of a theme family that share the same follow-up move
export interface ThemeSubgroup {
    via: string
    same_as_this: boolean
    members: ThemeRelative[]
    total: number
}

export interface ThemeLink {
    theme: string
    label: string
    description: string
    source: string
    family: string
    at: NetworkSummary
    inherited: boolean
    side: string
    via: string
    san: string
    captured_by: string | null
    outcome: Outcome | null
    regain_plies: number | null
    subgroups: ThemeSubgroup[]
    related: ThemeRelative[]
    related_total: number
}

export interface NetworkNodeData {
    node: NetworkSummary & { names: string[] }
    lineage: NetworkSummary[]
    parents: NetworkSummary[]
    children: NetworkSummary[]
    siblings: NetworkSummary[]
    transpositions: {
        other_routes_here: NetworkSummary[]
        children_that_transpose: (NetworkSummary & { also_reached_from: NetworkSummary[] })[]
    }
    themes: ThemeLink[]
}

export type Relation = 'child' | 'transposition' | 'theme' | 'sibling'

// One thumbnail in a row of the tree
export interface NetworkNeighbor {
    summary: NetworkSummary
    relation: Relation
    detail: string
    // Theme relatives only: how that sacrifice turned out
    outcome?: Outcome | null
    regainPlies?: number | null
}

// Edge and outline colors per relation type. Also used by the legend.
export const RELATION_STYLES: Record<Relation, { color: string, label: string }> = {
    child: { color: '#3b82f6', label: 'Next move (child)' },
    transposition: { color: '#f59e0b', label: 'Transposition (same position, other move order)' },
    theme: { color: '#a855f7', label: 'Same idea / same sacrifice' },
    sibling: { color: '#10b981', label: 'Sibling (same parent, other move)' },
}

// Badge text and outline style per outcome. Outlines keep the purple
// theme color; the line style tells the outcomes apart.
export const OUTCOME_STYLES: Record<Outcome, { label: string, borderStyle: string, description: string }> = {
    gambit: { label: 'gambit', borderStyle: 'solid', description: 'material stays down' },
    temporary: { label: 'temporary', borderStyle: 'dashed', description: 'material comes back later' },
    tactic: { label: 'tactic', borderStyle: 'double', description: 'wins material outright' },
    unclear: { label: 'unclear', borderStyle: 'dotted', description: 'line too short to tell' },
}

export type OutcomeFilter = 'all' | 'gambit' | 'temporary' | 'tactic'

export function outcomeBadge(outcome: Outcome | null | undefined, regainPlies?: number | null) {
    if (!outcome) return ''
    if (outcome === 'temporary' && regainPlies) return `temporary · ${regainPlies} plies`
    return OUTCOME_STYLES[outcome].label
}

// Earlier relation wins when one position shows up twice
const RELATION_ORDER: Relation[] = ['child', 'transposition', 'theme', 'sibling']

// Named openings first, then shorter lines, then alphabetical
function byNamedThenDepth(a: NetworkSummary, b: NetworkSummary) {
    if (a.named !== b.named) return a.named ? -1 : 1
    if (a.moves.length !== b.moves.length) return a.moves.length - b.moves.length
    return a.label.localeCompare(b.label)
}

// Turn one node's API response into the list of thumbnails for the next row.
// Each position appears once, under its strongest relation.
export function buildNeighbors(data: NetworkNodeData): NetworkNeighbor[] {
    const groups: Record<Relation, NetworkNeighbor[]> = {
        child: [], transposition: [], theme: [], sibling: [],
    }

    const children = [...data.children].sort(byNamedThenDepth)
    const transposingChildren = new Set(
        data.transpositions.children_that_transpose.map(child => child.key)
    )
    for (const child of children) {
        groups.child.push({
            summary: child,
            relation: 'child',
            detail: transposingChildren.has(child.key)
                ? `${child.move} (also reached by another move order)`
                : child.move ?? '',
        })
    }

    // Other move orders that reach this same position
    for (const route of data.transpositions.other_routes_here) {
        groups.transposition.push({
            summary: route,
            relation: 'transposition',
            detail: `${route.move} from here also reaches this position`,
        })
    }
    // Where this node's children can also be reached from
    for (const child of data.transpositions.children_that_transpose) {
        for (const other of child.also_reached_from) {
            groups.transposition.push({
                summary: other,
                relation: 'transposition',
                detail: `${other.move} here = ${child.move} from the current position`,
            })
        }
    }

    // Theme families: same pawn given up / same square hit, with the
    // sub-group (follow-up move) this position shares listed first
    for (const link of data.themes) {
        for (const group of link.subgroups ?? []) {
            for (const relative of group.members) {
                groups.theme.push({
                    summary: relative,
                    relation: 'theme',
                    detail: group.same_as_this
                        ? `${link.family}, same follow-up (${group.via})`
                        : `${link.family}, follow-up ${group.via}`,
                    outcome: relative.outcome,
                    regainPlies: relative.regain_plies,
                })
            }
        }
    }

    for (const sibling of [...data.siblings].sort(byNamedThenDepth)) {
        groups.sibling.push({ summary: sibling, relation: 'sibling', detail: sibling.move ?? '' })
    }

    const seen = new Set<string>([data.node.key])
    const result: NetworkNeighbor[] = []
    for (const relation of RELATION_ORDER) {
        for (const neighbor of groups[relation]) {
            if (seen.has(neighbor.summary.key)) continue
            seen.add(neighbor.summary.key)
            result.push(neighbor)
        }
    }
    return result
}

// Keep only theme relatives with the chosen outcome. Other relations
// (children, transpositions, siblings) are never filtered.
export function filterByOutcome(neighbors: NetworkNeighbor[], filter: OutcomeFilter) {
    if (filter === 'all') return neighbors
    return neighbors.filter(n => n.relation !== 'theme' || n.outcome === filter)
}

// How many thumbnails of each relation a row shows before "+N more"
export const ROW_LIMITS: Record<Relation, number> = {
    child: 10,
    transposition: 6,
    theme: 8,
    sibling: 6,
}

// Cut each relation group down to its limit, but always keep the
// position that is open on the next row so the path never disappears.
export function limitNeighbors(
    neighbors: NetworkNeighbor[],
    expanded: boolean,
    keepKey: string | null,
): { visible: NetworkNeighbor[], hidden: number } {
    if (expanded) return { visible: neighbors, hidden: 0 }
    const counts: Record<Relation, number> = { child: 0, transposition: 0, theme: 0, sibling: 0 }
    const visible: NetworkNeighbor[] = []
    for (const neighbor of neighbors) {
        const underLimit = counts[neighbor.relation] < ROW_LIMITS[neighbor.relation]
        if (underLimit || neighbor.summary.key === keepKey) {
            visible.push(neighbor)
            counts[neighbor.relation]++
        }
    }
    return { visible, hidden: neighbors.length - visible.length }
}

export function networkUrl(params: { fen?: string, name?: string }) {
    const query = new URLSearchParams()
    if (params.fen) query.set('fen', params.fen)
    if (params.name) query.set('name', params.name)
    const text = query.toString()
    return text ? `/api/opening-network/?${text}` : '/api/opening-network/'
}
