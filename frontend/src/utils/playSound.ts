// Our own sounds (scripts/make_sounds.py)
const SOUND_PATH = '/sound/pgnlens'

function playSound(sound: 'Move' | 'Capture' | 'Castle' | 'Error', isCheck = false) {
    if (sound === 'Castle') {
        new Audio(`${SOUND_PATH}/Move.wav`).play().catch(() => {})
        setTimeout(() => {
            new Audio(`${SOUND_PATH}/Move.wav`).play().catch(() => {})
        }, 105)
    } else {
        new Audio(`${SOUND_PATH}/${sound}.wav`).play().catch(() => {})
    }
    if (isCheck) {
        const checkSound = new Audio(`${SOUND_PATH}/Check.wav`)
        checkSound.volume = 0.15
        checkSound.play().catch(() => {})
    }
}

export default playSound
