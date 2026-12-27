// When a game was played, for the game page: "Jan 5, 2026, 9:20 PM" in your own time zone.
// Chess.com PGNs give the date and end time in UTC; with no time, just the date.
export function formatPlayed(date: string, time?: string | null, locale?: string): string {
    const [y, m, d] = (date || '').split('-').map(Number)
    if (!y || !m || !d) return ''
    if (time && /^\d{1,2}:\d{2}/.test(time)) {
        const when = new Date(`${date}T${time.length === 5 ? time + ':00' : time}Z`)
        if (!isNaN(when.getTime()))
            return when.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
    }
    return new Date(y, m - 1, d).toLocaleDateString(locale, { dateStyle: 'medium' })
}
