import { Link } from 'react-router-dom'
import type { GameCardData } from '../../types'
import MiniBoard from '../openingnetwork/MiniBoard'

interface GameCardProps {
    game: GameCardData
    variant?: 'child' | 'childOfChild'
    playerName?: string
}

const THUMB_PX = 168

// One game as a thumbnail tile: the board one move past its named opening (so games in the
// same opening look different), seen from the report player's side, with the players and result.
// The border is green for a win, red for a loss, grey for a draw.
function GameCard({ game, variant = 'child', playerName }: GameCardProps) {
    const playerColor = playerName === game.white_player ? 'white' : 'black'

    const linkTarget = playerName
        ? `/games/${game.id}?color=${playerColor}`
        : `/games/${game.id}`

    let outcome: 'win' | 'loss' | 'draw' | null = null
    if (playerName) {
        if (game.result === '1/2-1/2') outcome = 'draw'
        else if (game.result === '1-0') outcome = playerColor === 'white' ? 'win' : 'loss'
        else if (game.result === '0-1') outcome = playerColor === 'black' ? 'win' : 'loss'
    }
    const border = outcome === 'win' ? 'border-green-500'
        : outcome === 'loss' ? 'border-red-500'
        : 'border-gray-300 dark:border-gray-600'
    const background = variant === 'childOfChild' ? 'bg-gray-100 dark:bg-gray-700' : 'bg-gray-50 dark:bg-gray-800'

    return (
        <Link to={linkTarget} className="block">
            <div
                className={`border-2 ${border} ${background} rounded p-2 hover:shadow-md transition-shadow`}
                style={{ width: THUMB_PX + 18 }}
            >
                {game.preview && (
                    <div className="mb-1">
                        <MiniBoard fen={game.preview.fen} size={THUMB_PX} flipped={playerColor === 'black' && !!playerName} />
                        {game.preview.move && (
                            <p className="text-xs text-gray-500 mt-1">after {game.preview.move}</p>
                        )}
                    </div>
                )}
                <p className="font-semibold text-sm truncate" title={`${game.white_player} vs ${game.black_player}`}>
                    {game.white_player} vs {game.black_player}
                </p>
                <p className="text-xs text-gray-500 truncate" title={game.termination}>
                    {game.date} — {game.result}
                </p>
            </div>
        </Link>
    )
}

export default GameCard
