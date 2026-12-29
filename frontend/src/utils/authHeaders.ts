import { getToken } from './session'

function authHeaders() {
    const token = getToken()
    if (!token) {
        window.location.href = '/login'
        throw new Error('Not authenticated')
    }
    const csrfToken = document.cookie
        .split('; ')
        .find(row => row.startsWith('csrftoken='))
        ?.split('=')[1]
    return {
        'Authorization': `Token ${token}`,
        'X-CSRFToken': csrfToken || '',
    }
}

export default authHeaders