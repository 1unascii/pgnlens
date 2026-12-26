import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import authHeaders from '../utils/authHeaders'

type Source = 'chesscom' | 'file'
const TIME_CLASSES = ['bullet', 'blitz', 'rapid', 'daily'] as const
const GAME_COUNTS = [100, 250, 500, 1000]
const USERNAME_KEY = 'chesscomUsername'

// Make a report from a Chess.com username (the server fetches the games) or an uploaded PGN file
function ReportsCreate() {
    const navigate = useNavigate()
    const [file, setFile] = useState<File | null>(null)
    const [playerName, setPlayerName] = useState('')
    const [message, setMessage] = useState('')
    const [error, setError] = useState('')
    const [fading, setFading] = useState(false)
    const [uploading, setUploading] = useState(false)
    const [source, setSource] = useState<Source>('chesscom')
    const [username, setUsername] = useState(() => localStorage.getItem(USERNAME_KEY) ?? '')
    const [maxGames, setMaxGames] = useState(250)
    const [timeClasses, setTimeClasses] = useState<string[]>([...TIME_CLASSES])

    const ready = source === 'file'
        ? !!file && !!playerName
        : !!username.trim() && timeClasses.length > 0

    function toggleTimeClass(t: string) {
        setTimeClasses(timeClasses.includes(t) ? timeClasses.filter(x => x !== t) : [...timeClasses, t])
    }

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault()
        if (!ready || uploading) return

        setUploading(true)
        setError('')
        setMessage('')
        setFading(false)

        const formData = new FormData()
        if (source === 'file' && file) {
            formData.append('file', file)
            formData.append('player_name', playerName)
        } else {
            formData.append('chesscom_username', username.trim())
            formData.append('max_games', String(maxGames))
            formData.append('time_classes', timeClasses.join(','))
            localStorage.setItem(USERNAME_KEY, username.trim())
        }

        // Check for auth token before making the request.
        // authHeaders() redirects to /login if no token exists,
        // which causes a flash. Handle it gracefully instead.
        const token = localStorage.getItem('authToken')
        if (!token) {
            setUploading(false)
            setError('You must be logged in to create a report.')
            setMessage('')
            setTimeout(() => setFading(true), 1500)
            setTimeout(() => { setFading(false); navigate('/login') }, 2500)
            return
        }

        try {
            const response = await fetch('/api/reports/', {
                method: 'POST',
                headers: authHeaders(),
                body: formData,
            })

            setUploading(false)

            if (response.ok) {
                const data = await response.json().catch(() => null)
                setMessage(data?.games_created ? `Report created from ${data.games_created} games!` : 'Report created!')
                setError('')
                setTimeout(() => setFading(true), 1500)
                setTimeout(() => navigate('/reports'), 2500)
            } else if (response.status === 401 || response.status === 403) {
                // Token exists but is invalid/expired
                localStorage.removeItem('authToken')
                setError('Your session has expired. Please log in again.')
                setMessage('')
                setTimeout(() => setFading(true), 1500)
                setTimeout(() => { setFading(false); navigate('/login') }, 2500)
            } else {
                let errorMessage = 'Something went wrong.'
                try {
                    const data = await response.json()
                    if (data && typeof data === 'object') {
                        errorMessage = Object.values(data).flat().join(' ')
                    }
                } catch {
                    // Response wasn't JSON
                }
                setError(errorMessage)
                setMessage('')
                setTimeout(() => setFading(true), 3000)
                setTimeout(() => { setError(''); setFading(false) }, 4000)
            }
        } catch {
            setUploading(false)
            setError('Request timed out.')
            setTimeout(() => setFading(true), 3000)
            setTimeout(() => { setError(''); setFading(false) }, 4000)
        }
    }

    return (
        <div className="max-w-md mx-auto p-4">
            <h1 className="text-2xl font-bold mb-4">New Report</h1>
            <div className="flex mb-6 border rounded overflow-hidden">
                {([['chesscom', 'From Chess.com'], ['file', 'Upload a PGN file']] as [Source, string][]).map(([s, label]) => (
                    <button
                        key={s}
                        type="button"
                        onClick={() => setSource(s)}
                        className={`flex-1 py-2 font-semibold ${source === s
                            ? 'bg-blue-500 text-white'
                            : 'hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {source === 'chesscom' ? (
            <form onSubmit={handleSubmit} className="space-y-4">
                <input
                    type="text"
                    placeholder="Chess.com username"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    className="border rounded p-2 w-full bg-white dark:bg-gray-800"
                />
                <label className="flex items-center gap-2 text-sm">
                    Your last
                    <select
                        value={maxGames}
                        onChange={e => setMaxGames(Number(e.target.value))}
                        className="border rounded p-1 bg-white dark:bg-gray-800"
                    >
                        {GAME_COUNTS.map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                    games
                </label>
                <div className="flex flex-wrap gap-4 text-sm">
                    {TIME_CLASSES.map(t => (
                        <label key={t} className="flex items-center gap-1 capitalize">
                            <input
                                type="checkbox"
                                checked={timeClasses.includes(t)}
                                onChange={() => toggleTimeClass(t)}
                            />
                            {t}
                        </label>
                    ))}
                </div>
                <button
                    type="submit"
                    disabled={!ready || uploading}
                    className="bg-blue-500 text-white rounded p-2 w-full font-semibold
                               disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {uploading ? 'Fetching your games...' : 'Get Games and Create Report'}
                </button>
                <p className="text-xs text-gray-500">
                    Standard chess only (no Chess960 or other variants). A large number of games can take a minute.
                </p>
            </form>
            ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
                <input
                    type="file"
                    accept=".pgn"
                    required
                    onChange={(event) => setFile(event.target.files?.[0] || null)}
                    className="block w-full text-sm border rounded p-2 bg-white dark:bg-gray-800"
                />
                <input
                    type="text"
                    placeholder="Enter player name"
                    value={playerName}
                    onChange={(event) => setPlayerName(event.target.value)}
                    className="border rounded p-2 w-full bg-white dark:bg-gray-800"
                />
                <button
                    type="submit"
                    disabled={!ready || uploading}
                    className="bg-blue-500 text-white rounded p-2 w-full font-semibold
                               disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {uploading ? 'Uploading...' : 'Upload and Create Report'}
                </button>
            </form>
            )}

            {/* Success or error popup */}
            {(message || error) && (
                <div
                    className={`fixed inset-0 flex items-start justify-center pt-32 bg-black/50 z-50
                                 transition-opacity duration-1000 ${fading ? 'opacity-0' : 'opacity-100'}`}
                    onClick={() => { setError(''); setMessage(''); setFading(false) }}
                >
                    <div className="bg-white dark:bg-gray-800 rounded-lg p-6 shadow-lg text-center">
                        {message && <p className="text-lg font-bold text-green-500">{message}</p>}
                        {error && <p className="text-lg font-bold text-red-500">{error}</p>}
                    </div>
                </div>
            )}
        </div>
    )
}

export default ReportsCreate
