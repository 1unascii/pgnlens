import { describe, it, expect } from 'vitest'
import { boardSizeFor } from './useBoardSize'

describe('boardSizeFor', () => {
    it('is full size on a big screen', () => {
        expect(boardSizeFor(1920, 768, { evalBar: true, sidePanel: 370 })).toBe(768)
    })

    it('fills the width of a phone, less the padding and eval bar', () => {
        expect(boardSizeFor(390, 768)).toBe(350)
        expect(boardSizeFor(390, 768, { evalBar: true })).toBe(302)
    })

    it('leaves room for the side panel only when it sits beside the board', () => {
        expect(boardSizeFor(900, 768, { sidePanel: 370 })).toBe(768)      // panel goes underneath
        expect(boardSizeFor(1100, 768, { sidePanel: 370 })).toBe(690)
    })

    it('never gets tiny', () => {
        expect(boardSizeFor(200, 768)).toBe(240)
    })
})
