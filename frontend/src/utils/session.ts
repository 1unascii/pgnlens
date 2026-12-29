// Who this browser is to the server: the logged-in account's token, or a guest's.
// Anyone can make reports and play; only saving reports needs a login. The first time a
// visitor needs an identity the server makes them a guest, kept in a session cookie: it's
// shared between tabs and gone when the browser closes. (sessionStorage is per tab, so the
// report would be lost when the "verify your email" link opens a new one.)
// Logging in moves the guest's reports into the account, which is what saves them.
const ACCOUNT = 'authToken'
const GUEST = 'guestToken'

function guestToken(): string | null {
    return document.cookie.split('; ').find(c => c.startsWith(`${GUEST}=`))?.split('=')[1] || null
}

function setGuestToken(key: string) {
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${GUEST}=${key}; path=/; SameSite=Lax${secure}`
}

function forgetGuest() {
    document.cookie = `${GUEST}=; path=/; max-age=0`
}

export function getToken(): string | null {
    return localStorage.getItem(ACCOUNT) ?? guestToken()
}

export function isGuest(): boolean {
    return !localStorage.getItem(ACCOUNT) && !!guestToken()
}

// Shared, so two callers at once don't make two guests
let pending: Promise<string> | null = null

export async function ensureToken(): Promise<string> {
    const token = getToken()
    if (token) return token
    pending ??= newGuest().finally(() => { pending = null })
    return pending
}

async function newGuest(): Promise<string> {
    const response = await fetch('/api/auth/guest/', { method: 'POST' })
    if (!response.ok) throw new Error(`Couldn't start a guest session (${response.status})`)
    const { key, username } = await response.json()
    setGuestToken(key)
    localStorage.setItem('username', username)   // live games use it to tell which side is yours
    return key
}

// Forget a token the server refused. True if it was a login, false if it was a guest.
export function dropToken(): boolean {
    const wasAccount = !!localStorage.getItem(ACCOUNT)
    if (wasAccount) localStorage.removeItem(ACCOUNT)
    else forgetGuest()
    return wasAccount
}

// Right after logging in: move the guest's reports into the account.
// If it fails, the guest token stays, and logging in again this session retries.
export async function claimGuest(): Promise<void> {
    const guest = guestToken()
    if (!guest) return
    try {
        const response = await fetch('/api/auth/claim-guest/', {
            method: 'POST',
            headers: {
                'Authorization': `Token ${localStorage.getItem(ACCOUNT)}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ guest_token: guest }),
        })
        // 404: the guest no longer exists, so there's nothing left to move
        if (response.ok || response.status === 404) forgetGuest()
    } catch {
        // Offline; the guest token stays
    }
}
