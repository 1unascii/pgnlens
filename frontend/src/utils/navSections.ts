// Which navbar tab a page belongs to, so the tab you're in is shaded
const SECTIONS: [string, string[]][] = [
    ['/reports', ['/reports', '/games']],
    ['/practice', ['/practice']],
    ['/tutorials', ['/tutorials']],
    ['/openings/network', ['/openings']],
    ['/play', ['/play']],
    ['/profile', ['/profile']],
]

export function sectionOf(pathname: string): string | null {
    for (const [tab, prefixes] of SECTIONS) {
        if (prefixes.some(prefix => pathname === prefix || pathname.startsWith(prefix + '/'))) return tab
    }
    return null
}
