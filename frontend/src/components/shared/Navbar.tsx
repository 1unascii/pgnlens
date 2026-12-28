import { Outlet, Link, useLocation } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { FaSun, FaMoon, FaBookOpen, FaProjectDiagram, FaGraduationCap } from 'react-icons/fa'
import { GiCrossedSwords } from 'react-icons/gi'
import authHeaders from '../../utils/authHeaders'
import { sectionOf } from '../../utils/navSections'

const TAB = 'font-semibold flex items-center gap-1.5 rounded px-2 py-1'
const ACTIVE = 'bg-blue-100 text-blue-800 dark:bg-blue-900/70 dark:text-blue-100'
const IDLE = 'hover:bg-gray-100 dark:hover:bg-gray-800'

function Navbar() {
    const section = sectionOf(useLocation().pathname)
    const tabClass = (tab: string) => `${TAB} ${section === tab ? ACTIVE : IDLE}`
    const [darkMode, setDarkMode] = useState(() => {
        return localStorage.getItem('theme') === 'dark'
    })

    const [isLoggedIn, setIsLoggedIn] = useState(() => {
        return !!localStorage.getItem('authToken')
    })

    // Verify auth status against the server on mount.
    // localStorage may be stale (e.g. token cleared by browser restart
    // but session cookie still valid, or vice versa).
    useEffect(() => {
        const token = localStorage.getItem('authToken')
        if (!token) return // No token — definitely not logged in

        async function verifyAuth() {
            try {
                const response = await fetch('/api/auth/user/', {
                    headers: { 'Authorization': `Token ${token}` },
                })
                if (response.ok) {
                    setIsLoggedIn(true)
                } else {
                    // Server says token is invalid — clear it
                    localStorage.removeItem('authToken')
                    setIsLoggedIn(false)
                }
            } catch {
                // Network error — keep localStorage state as-is
            }
        }
        verifyAuth()
    }, [])

    useEffect(() => {
        if (darkMode) {
            document.documentElement.classList.add('dark')
            localStorage.setItem('theme', 'dark')
        } else {
            document.documentElement.classList.remove('dark')
            localStorage.setItem('theme', 'light')
        }
    }, [darkMode])

    return (
        <div>
            {/* Wraps onto two lines on a phone instead of running off the screen */}
            <nav className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 sm:px-6 py-3 border-b
                            bg-white dark:bg-gray-900 text-black dark:text-white
                            border-gray-200 dark:border-gray-700">
                {/* Left side — main navigation */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-2 sm:gap-x-3">
                    <Link to="/reports" className={tabClass('/reports')} aria-current={section === '/reports' ? 'page' : undefined}>
                        <svg viewBox="0 0 76 76" width="18" height="18">
                            <rect x="2" y="2" width="56" height="56" rx="4" fill="#1a1a2e"/>
                            <rect x="4" y="4" width="13" height="13" fill="#f0d9b5"/>
                            <rect x="17" y="4" width="13" height="13" fill="#b58863"/>
                            <rect x="30" y="4" width="13" height="13" fill="#f0d9b5"/>
                            <rect x="43" y="4" width="13" height="13" fill="#b58863"/>
                            <rect x="4" y="17" width="13" height="13" fill="#b58863"/>
                            <rect x="17" y="17" width="13" height="13" fill="#f0d9b5"/>
                            <rect x="30" y="17" width="13" height="13" fill="#b58863"/>
                            <rect x="43" y="17" width="13" height="13" fill="#f0d9b5"/>
                            <rect x="4" y="30" width="13" height="13" fill="#f0d9b5"/>
                            <rect x="17" y="30" width="13" height="13" fill="#b58863"/>
                            <rect x="30" y="30" width="13" height="13" fill="#f0d9b5"/>
                            <rect x="43" y="30" width="13" height="13" fill="#b58863"/>
                            <rect x="4" y="43" width="13" height="13" fill="#b58863"/>
                            <rect x="17" y="43" width="13" height="13" fill="#f0d9b5"/>
                            <rect x="30" y="43" width="13" height="13" fill="#b58863"/>
                            <rect x="43" y="43" width="13" height="13" fill="#f0d9b5"/>
                            <circle cx="44" cy="44" r="23" fill="rgba(26,26,46,0.4)" stroke="#3b82f6" strokeWidth="3.5"/>
                            <line x1="60" y1="60" x2="73" y2="73" stroke="#3b82f6" strokeWidth="5" strokeLinecap="round"/>
                        </svg>
                        Analyze
                    </Link>
                    <Link to="/practice" className={tabClass('/practice')} aria-current={section === '/practice' ? 'page' : undefined}>
                        <FaBookOpen />
                        Practice
                    </Link>
                    <Link to="/tutorials" className={tabClass('/tutorials')} aria-current={section === '/tutorials' ? 'page' : undefined}>
                        <FaGraduationCap />
                        Tutorials
                    </Link>
                    <Link to="/openings/network" className={tabClass('/openings/network')} aria-current={section === '/openings/network' ? 'page' : undefined}>
                        <FaProjectDiagram />
                        Network
                    </Link>
                    <Link to="/play" className={tabClass('/play')} aria-current={section === '/play' ? 'page' : undefined}>
                        <GiCrossedSwords />
                        Live Arena
                    </Link>
                </div>

                {/* Right side — theme toggle, separator, auth links */}
                <div className="flex items-center gap-4">
                    <button
                        onClick={() => setDarkMode(!darkMode)}
                        className="text-xl"
                    >
                        {darkMode ? <FaSun /> : <FaMoon />}
                    </button>

                    <span className="text-gray-400">|</span>

                    {isLoggedIn ? (
                        <>
                            <button
                                onClick={async () => {
                                    await fetch('/api/auth/logout/', {
                                        method: 'POST',
                                        headers: authHeaders(),
                                    })
                                    localStorage.removeItem('authToken')
                                    setIsLoggedIn(false)
                                    window.location.href = '/login'
                                }}
                                className="hover:underline"
                            >
                                Logout
                            </button>
                            <Link to="/profile" className={`rounded px-2 py-1 ${section === '/profile' ? ACTIVE : IDLE}`}
                                  aria-current={section === '/profile' ? 'page' : undefined}>
                                Profile
                            </Link>
                        </>
                    ) : (
                        <>
                            <Link to="/login" className="hover:underline">
                                Login
                            </Link>
                            <Link to="/register" className="hover:underline">
                                Register
                            </Link>
                        </>
                    )}
                </div>
            </nav>

            {/* Page content renders here */}
            <main className="bg-white dark:bg-gray-900 text-black dark:text-white min-h-screen">
                <Outlet />
            </main>
            <footer className="bg-white dark:bg-gray-900 text-gray-500 text-xs text-center py-3">
                <Link to="/credits" className="hover:underline">Credits and licences</Link>
            </footer>
        </div>
    )
}

export default Navbar