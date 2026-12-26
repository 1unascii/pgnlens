import { render, screen } from '@testing-library/react'
import PlayerBar from './PlayerBar'

describe('PlayerBar', () => {

    it('renders the player name', () => {
        render(<PlayerBar name="Magnus" elo={2850} capturedPieces={[]} />)
        expect(screen.getByText('Magnus')).toBeInTheDocument()
    })

    it('renders the elo in parentheses', () => {
        render(<PlayerBar name="Magnus" elo={2850} capturedPieces={[]} />)
        expect(screen.getByText('(2850)')).toBeInTheDocument()
    })

    it('does not render elo when null', () => {
        render(<PlayerBar name="Magnus" elo={null} capturedPieces={[]} />)
        expect(screen.queryByText(/\(/)).not.toBeInTheDocument()
    })

    it('renders captured pieces', () => {
        render(
            <PlayerBar name="Magnus" elo={2850} capturedPieces={['P', 'n']} />
        )
        expect(screen.getByAltText('wP')).toHaveAttribute('src', '/piece/damask/wP.svg')
        expect(screen.getByAltText('bN')).toHaveAttribute('src', '/piece/damask/bN.svg')
    })

    it('shows the material lead when ahead', () => {
        render(<PlayerBar name="Magnus" elo={null} capturedPieces={['p', 'p']} advantage={2} />)
        expect(screen.getByText('+2')).toHaveAttribute('title', 'Up 2 points of material')
    })

    it('shows no lead when level or behind', () => {
        const { rerender } = render(<PlayerBar name="Magnus" elo={null} capturedPieces={[]} advantage={0} />)
        expect(screen.queryByText(/^\+/)).not.toBeInTheDocument()
        rerender(<PlayerBar name="Magnus" elo={null} capturedPieces={[]} advantage={-3} />)
        expect(screen.queryByText(/^\+/)).not.toBeInTheDocument()
    })
})
