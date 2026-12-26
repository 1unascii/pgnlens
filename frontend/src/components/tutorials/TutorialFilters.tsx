import type { Side } from '../../utils/tutorialProgress'

export interface Filters {
    side: Side | 'all'
    category: string          // 'all' or e.g. "Open Game"
}

interface TutorialFiltersProps {
    filters: Filters
    categories: string[]      // the ones there's something in, in order
    onChange: (filters: Filters) => void
}

const chip = (on: boolean) =>
    `rounded-full border px-3 py-1 text-sm ${on
        ? 'bg-blue-500 border-blue-500 text-white'
        : 'hover:bg-gray-100 dark:hover:bg-gray-700'}`

// Narrow the tutorials page to one colour and/or one kind of opening
function TutorialFilters({ filters, categories, onChange }: TutorialFiltersProps) {
    const sides: [Filters['side'], string][] = [['all', 'Both colours'], ['white', 'As White'], ['black', 'As Black']]
    return (
        <div className="mb-6 flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Colour">
                {sides.map(([side, label]) => (
                    <button key={side} type="button" aria-pressed={filters.side === side}
                            onClick={() => onChange({ ...filters, side })} className={chip(filters.side === side)}>
                        {label}
                    </button>
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Category">
                {['all', ...categories].map(category => (
                    <button key={category} type="button" aria-pressed={filters.category === category}
                            onClick={() => onChange({ ...filters, category })} className={chip(filters.category === category)}>
                        {category === 'all' ? 'All openings' : category}
                    </button>
                ))}
            </div>
        </div>
    )
}

export default TutorialFilters
