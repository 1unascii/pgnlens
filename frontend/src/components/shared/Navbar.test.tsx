import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Navbar from './Navbar'
import { sectionOf } from '../../utils/navSections'

// Mock localStorage since the threads pool doesn't provide it
const mockStorage: Record<string, string> = {}

beforeEach(() => {
    Object.keys(mockStorage).forEach(key => delete mockStorage[key])
    Object.defineProperty(globalThis, 'localStorage', {
        value: {
            getItem: vi.fn((key: string) => mockStorage[key] ?? null),
            setItem: vi.fn((key: string, value: string) => { mockStorage[key] = value }),
            removeItem: vi.fn((key: string) => { delete mockStorage[key] }),
        },
        writable: true,
    })
})

describe('Navbar', () => {

    it('renders Analyze and Practice links', () => {
        render(
            <MemoryRouter>
                <Navbar />
            </MemoryRouter>
        )
        expect(screen.getByText('Analyze')).toBeInTheDocument()
        expect(screen.getByText('Practice')).toBeInTheDocument()
    })

    it('shows Login and Register when logged out', () => {
        render(
            <MemoryRouter>
                <Navbar />
            </MemoryRouter>
        )
        expect(screen.getByText('Login')).toBeInTheDocument()
        expect(screen.getByText('Register')).toBeInTheDocument()
    })

    it('shows Logout and Profile when logged in', () => {
        mockStorage['authToken'] = 'fake-token'
        render(
            <MemoryRouter>
                <Navbar />
            </MemoryRouter>
        )
        expect(screen.getByText('Logout')).toBeInTheDocument()
        expect(screen.getByText('Profile')).toBeInTheDocument()
    })

    it('renders a theme toggle button', () => {
        render(
            <MemoryRouter>
                <Navbar />
            </MemoryRouter>
        )
        const buttons = screen.getAllByRole('button')
        expect(buttons.length).toBeGreaterThanOrEqual(1)
    })
})

describe('Navbar tab shading', () => {
    it('shades the tab for the section you are in', () => {
        render(
            <MemoryRouter initialEntries={['/tutorials/caro-kann/advance']}>
                <Navbar />
            </MemoryRouter>
        )
        expect(screen.getByText('Tutorials').closest('a')).toHaveAttribute('aria-current', 'page')
        expect(screen.getByText('Practice').closest('a')).not.toHaveAttribute('aria-current')
    })

    it('knows which tab each page belongs to', () => {
        expect(sectionOf('/games/12')).toBe('/reports')
        expect(sectionOf('/reports/create')).toBe('/reports')
        expect(sectionOf('/practice/position')).toBe('/practice')
        expect(sectionOf('/openings/network')).toBe('/openings/network')
        expect(sectionOf('/play/abc')).toBe('/play')
        expect(sectionOf('/login')).toBeNull()
        expect(sectionOf('/playground')).toBeNull()
    })
})
