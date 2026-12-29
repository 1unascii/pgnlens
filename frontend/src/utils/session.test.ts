import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { claimGuest, dropToken, ensureToken, getToken, isGuest } from './session'

let store: Record<string, string>
const setGuest = (key: string) => { document.cookie = `guestToken=${key}; path=/` }

beforeEach(() => {
    store = {}
    document.cookie = 'guestToken=; path=/; max-age=0'
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => { store[k] = v },
        removeItem: (k: string) => { delete store[k] },
    })
})
afterEach(() => vi.unstubAllGlobals())

const reply = (status: number, body: unknown = {}) =>
    vi.fn().mockResolvedValue({ ok: status < 400, status, json: () => Promise.resolve(body) })

describe('ensureToken', () => {
    it('makes one guest, even when asked twice at once', async () => {
        const fetchMock = reply(201, { key: 'g1', username: 'guest-1' })
        vi.stubGlobal('fetch', fetchMock)
        expect(await Promise.all([ensureToken(), ensureToken()])).toEqual(['g1', 'g1'])
        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(getToken()).toBe('g1')
        expect(store).toEqual({ username: 'guest-1' })   // the token is only in the session cookie
        expect(isGuest()).toBe(true)
    })

    it('uses the login when there is one', async () => {
        store = { authToken: 'a' }
        setGuest('g')
        const fetchMock = reply(201)
        vi.stubGlobal('fetch', fetchMock)
        expect(await ensureToken()).toBe('a')
        expect(fetchMock).not.toHaveBeenCalled()
        expect(isGuest()).toBe(false)
    })

    it('fails without saving anything, and can be tried again', async () => {
        vi.stubGlobal('fetch', reply(500))
        await expect(ensureToken()).rejects.toThrow()
        expect(store).toEqual({})
        expect(getToken()).toBeNull()
        vi.stubGlobal('fetch', reply(201, { key: 'g2', username: 'guest-2' }))
        expect(await ensureToken()).toBe('g2')
    })
})

describe('dropToken', () => {
    it('drops the login before the guest', () => {
        store = { authToken: 'a' }
        setGuest('g')
        expect(dropToken()).toBe(true)
        expect(getToken()).toBe('g')
        expect(dropToken()).toBe(false)
        expect(getToken()).toBeNull()
    })
})

describe('claimGuest', () => {
    it('sends the guest token as the logged-in user, then forgets it', async () => {
        store = { authToken: 'a' }
        setGuest('g')
        const fetchMock = reply(200)
        vi.stubGlobal('fetch', fetchMock)
        await claimGuest()
        const [url, options] = fetchMock.mock.calls[0]
        expect(url).toBe('/api/auth/claim-guest/')
        expect(options.headers.Authorization).toBe('Token a')
        expect(JSON.parse(options.body)).toEqual({ guest_token: 'g' })
        expect(store).toEqual({ authToken: 'a' })
        expect(document.cookie).not.toContain('guestToken')
    })

    it('keeps the guest token if the server fails', async () => {
        store = { authToken: 'a' }
        setGuest('g')
        vi.stubGlobal('fetch', reply(500))
        await claimGuest()
        expect(document.cookie).toContain('guestToken=g')
    })
})
