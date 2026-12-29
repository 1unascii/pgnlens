import { Link } from 'react-router-dom'
import { isGuest } from '../../utils/session'

// Shown to anyone not logged in who has a report: logging in is what saves it
function SaveReportsPrompt({ children }: { children: string }) {
    if (!isGuest()) return null
    return (
        <p className="text-sm text-center mb-4 rounded p-2 bg-blue-50 text-blue-900 dark:bg-blue-900/40 dark:text-blue-100">
            {children} <Link to="/login" className="underline">Log in</Link> or{' '}
            <Link to="/register" className="underline">register</Link> to save.
        </p>
    )
}

export default SaveReportsPrompt
