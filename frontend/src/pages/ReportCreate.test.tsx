import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import ReportCreate from './ReportCreate'

// The upload form is the second tab; Chess.com is the default
async function openUploadTab() {
    await userEvent.click(screen.getByText('Upload a PGN file'))
}

beforeEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(globalThis, 'localStorage', {
        value: {
            getItem: vi.fn(() => 'fake-token'),
            setItem: vi.fn(),
            removeItem: vi.fn(),
        },
        writable: true,
    })
})

describe('ReportCreate', () => {

    it('starts on the Chess.com form', async () => {
        vi.mocked(localStorage.getItem).mockReturnValue(null)
        render(
            <MemoryRouter>
                <ReportCreate />
            </MemoryRouter>
        )
        const button = screen.getByText('Get Games and Create Report')
        expect(button).toBeDisabled()
        await userEvent.type(screen.getByPlaceholderText('Chess.com username'), '1una5cii')
        expect(button).toBeEnabled()
    })

    it('sends the username, game count and time controls', async () => {
        vi.mocked(localStorage.getItem).mockImplementation(k => (k === 'authToken' ? 'fake-token' : null))
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ games_created: 250 }) })
        vi.stubGlobal('fetch', fetchMock)
        render(
            <MemoryRouter>
                <ReportCreate />
            </MemoryRouter>
        )
        await userEvent.type(screen.getByPlaceholderText('Chess.com username'), '1una5cii')
        await userEvent.click(screen.getByLabelText('bullet'))
        await userEvent.click(screen.getByText('Get Games and Create Report'))
        const body = fetchMock.mock.calls[0][1].body as FormData
        expect(body.get('chesscom_username')).toBe('1una5cii')
        expect(body.get('max_games')).toBe('250')
        expect(body.get('time_classes')).toBe('blitz,rapid,daily')
        expect(await screen.findByText('Report created from 250 games!')).toBeInTheDocument()
        vi.unstubAllGlobals()
    })

    it('makes a report without a login, as a guest', async () => {
        vi.mocked(localStorage.getItem).mockReturnValue(null)
        document.cookie = 'guestToken=; path=/; max-age=0'
        const fetchMock = vi.fn((url: string) => Promise.resolve({
            ok: true,
            json: () => Promise.resolve(url === '/api/auth/guest/' ? { key: 'g1', username: 'guest-1' } : { games_created: 5 }),
        }))
        vi.stubGlobal('fetch', fetchMock)
        render(
            <MemoryRouter>
                <ReportCreate />
            </MemoryRouter>
        )
        await userEvent.type(screen.getByPlaceholderText('Chess.com username'), 'someone')
        await userEvent.click(screen.getByText('Get Games and Create Report'))
        expect(await screen.findByText('Report created from 5 games!')).toBeInTheDocument()
        const [url, options] = fetchMock.mock.calls[1] as unknown as [string, { headers: Record<string, string> }]
        expect(url).toBe('/api/reports/')
        expect(options.headers.Authorization).toBe('Token g1')
        document.cookie = 'guestToken=; path=/; max-age=0'
        vi.unstubAllGlobals()
    })

    it('renders the upload form', async () => {
        render(
            <MemoryRouter>
                <ReportCreate />
            </MemoryRouter>
        )
        await openUploadTab()
        expect(screen.getByPlaceholderText('Enter player name')).toBeInTheDocument()
        expect(screen.getByText('Upload and Create Report')).toBeInTheDocument()
    })

    it('submit button is disabled when no file or player name', async () => {
        render(
            <MemoryRouter>
                <ReportCreate />
            </MemoryRouter>
        )
        await openUploadTab()
        const button = screen.getByText('Upload and Create Report')
        expect(button).toBeDisabled()
    })

    it('accepts a file input', async () => {
        render(
            <MemoryRouter>
                <ReportCreate />
            </MemoryRouter>
        )
        await openUploadTab()
        const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
        expect(fileInput).toBeInTheDocument()
        expect(fileInput.accept).toBe('.pgn')
    })

    it('accepts player name input', async () => {
        render(
            <MemoryRouter>
                <ReportCreate />
            </MemoryRouter>
        )
        await openUploadTab()
        const input = screen.getByPlaceholderText('Enter player name')
        await userEvent.type(input, 'TestPlayer')
        expect(input).toHaveValue('TestPlayer')
    })
})
