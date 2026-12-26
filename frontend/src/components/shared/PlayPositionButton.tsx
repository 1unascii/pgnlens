import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DEFAULT_DEPTH, ELO_LABELS, loadMyRating, type MyRating } from '../../utils/engineStrength'
import { practiceLink, type PracticeFrom } from '../../utils/practiceLink'

interface PlayPositionButtonProps {
    from: PracticeFrom
    className?: string
}

const STRENGTHS = [...new Set(Object.values(ELO_LABELS))]

// "Play this position vs Stockfish", with the engine's strength beside it. The strength
// starts at your Chess.com rating when one is saved (else the practice default).
function PlayPositionButton({ from, className = '' }: PlayPositionButtonProps) {
    const [mine, setMine] = useState<MyRating | null>(null)
    const [elo, setElo] = useState(0)     // 0: yours (or the default)

    useEffect(() => {
        let live = true
        loadMyRating().then(rating => { if (live) setMine(rating) })
        return () => { live = false }
    }, [])

    return (
        <div className={`inline-flex items-stretch rounded overflow-hidden shadow-sm ${className}`}>
            <Link
                to={practiceLink({ ...from, elo: elo || undefined })}
                className="px-4 py-2 bg-blue-600 text-white font-semibold hover:bg-blue-700 whitespace-nowrap"
            >
                ♞ Play this position vs Stockfish
            </Link>
            <select
                value={elo}
                onChange={event => setElo(Number(event.target.value))}
                aria-label="Stockfish strength"
                title="Stockfish strength"
                className="bg-blue-800 text-white text-sm px-2 border-l border-blue-900 cursor-pointer"
            >
                <option value={0}>{mine ? `Your ELO (${mine.rating})` : `Default (~${ELO_LABELS[DEFAULT_DEPTH]})`}</option>
                {STRENGTHS.map(value => (
                    <option key={value} value={value}>~{value}</option>
                ))}
            </select>
        </div>
    )
}

export default PlayPositionButton
