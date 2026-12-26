import { useState } from 'react'
import { Chess } from 'chess.js'
import { Link } from 'react-router-dom'
import { practiceLink } from '../../utils/practiceLink'
import type { UncoveredOpening } from '../../utils/tutorialRecommend'

const SHOWN = 6

// UCI moves to SAN, stopping at the first one that doesn't fit
function toSan(uci: string[]): string[] {
    const chess = new Chess()
    const out: string[] = []
    for (const m of uci) {
        try { out.push(chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] || undefined }).san) } catch { break }
    }
    return out
}

function movesText(sans: string[]): string {
    return sans.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}.${san}` : san)).join(' ')
}

// The openings you play that no course covers yet, most played first, with your record.
// Practise one against Stockfish from the moves all those games share.
function UncoveredOpenings({ openings }: { openings: UncoveredOpening[] }) {
    const [open, setOpen] = useState(false)
    if (openings.length === 0) return null
    const shown = open ? openings : openings.slice(0, SHOWN)

    return (
        <div className="mb-6 border rounded p-4">
            <h2 className="text-lg font-bold">Your openings with no course yet</h2>
            <p className="text-sm text-gray-500 mb-3">
                What you play that the courses don't cover, most played first. New courses will come from these.
            </p>
            <div className="flex flex-col gap-2">
                {shown.map(o => {
                    const sans = toSan(o.moves)
                    return (
                        <div key={`${o.family}/${o.side}`} className="flex flex-wrap items-center gap-3 border-t pt-2 first:border-t-0 first:pt-0">
                            <div className="flex-1 min-w-64">
                                <p className="font-semibold">
                                    {o.family}
                                    <span className="ml-2 text-xs font-normal text-gray-400">as {o.side}{o.category ? ` · ${o.category}` : ''}</span>
                                </p>
                                <p className="text-xs text-gray-500">
                                    {o.games} game{o.games === 1 ? '' : 's'} ({o.wins}W {o.losses}L {o.draws}D)
                                    {o.commonLine !== o.family ? ` · most often ${o.commonLine}` : ''}
                                    {sans.length > 0 ? ` · ${movesText(sans)}` : ''}
                                </p>
                            </div>
                            <Link
                                to={practiceLink({ moves: sans, side: o.side, title: o.family })}
                                className="rounded border px-3 py-1 font-semibold hover:bg-gray-100 dark:hover:bg-gray-700"
                            >
                                Practise vs Stockfish
                            </Link>
                        </div>
                    )
                })}
            </div>
            {openings.length > SHOWN && (
                <button onClick={() => setOpen(!open)} className="mt-2 text-sm text-blue-600 dark:text-blue-400 hover:underline">
                    {open ? 'Show fewer' : `Show all ${openings.length}`}
                </button>
            )}
        </div>
    )
}

export default UncoveredOpenings
