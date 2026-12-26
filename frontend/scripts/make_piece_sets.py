"""Draw the Art Deco, Art Nouveau and Gothic piece sets as SVGs into public/piece/<set>/.

Run from the frontend folder:  python scripts/make_piece_sets.py
Each piece is drawn on a 45x45 grid (the same as the Lichess sets). Symmetric shapes are given
as their right half, from the top of the centre line down to the bottom of it, and mirrored.
"""
import math
from pathlib import Path

CX = 22.5
OUT = Path(__file__).resolve().parent.parent / 'public' / 'piece'


def fmt(n):
    return f'{n:.2f}'.rstrip('0').rstrip('.')


def pt(dx, y, mirror=False):
    return f'{fmt(CX - dx if mirror else CX + dx)} {fmt(y)}'


def sym(start, segs):
    """Symmetric path. start=(dx,y) on the centre line; segs are ('L',p) or ('C',c1,c2,p)."""
    d = ['M ' + pt(*start)]
    for s in segs:
        d.append(('L ' if s[0] == 'L' else 'C ') + ', '.join(pt(*p) for p in s[1:]))
    # Walk back up the left side: each segment reversed and mirrored.
    pts = [start] + [s[-1] for s in segs]
    for i in range(len(segs) - 1, -1, -1):
        s, prev = segs[i], pts[i]
        if s[0] == 'L':
            d.append('L ' + pt(*prev, mirror=True))
        else:
            d.append('C ' + ', '.join(pt(*p, mirror=True) for p in (s[2], s[1], prev)))
    return ' '.join(d) + ' Z'


def sym_poly(points):
    """Symmetric polygon from the right half, top centre to bottom centre."""
    right = [pt(*p) for p in points]
    left = [pt(*p, mirror=True) for p in reversed(points[1:-1])]
    return 'M ' + ' L '.join(right + left) + ' Z'


def poly(points):
    return 'M ' + ' L '.join(f'{fmt(x)} {fmt(y)}' for x, y in points) + ' Z'


def mirror_x(d_points):
    return [(45 - x, y) for x, y in d_points]


# Parts: (kind, path d or element) where kind picks the colours.
#   body: main fill + outline;  acc: accent fill + outline;  line: accent stroke only;
#   dark: outline-coloured fill (eyes, nostrils);  bar: outlined thick accent line.
def body(d): return ('body', d)
def acc(d): return ('acc', d)
def line(d, w=1.5): return ('line', d, w)
def dark(d): return ('dark', d)
def bar(d, w=1.8): return ('bar', d, w)


def circle(x, y, r):
    return f'M {fmt(x - r)} {fmt(y)} a {fmt(r)} {fmt(r)} 0 1 0 {fmt(2 * r)} 0 a {fmt(r)} {fmt(r)} 0 1 0 {fmt(-2 * r)} 0 Z'


def render(parts, c):
    out = []
    for p in parts:
        kind, d = p[0], p[1]
        if kind == 'body':
            out.append(f'<path d="{d}" fill="{c["main"]}" stroke="{c["edge"]}" stroke-width="1.3"/>')
        elif kind == 'acc':
            out.append(f'<path d="{d}" fill="{c["acc"]}" stroke="{c["edge"]}" stroke-width="0.9"/>')
        elif kind == 'line':
            out.append(f'<path d="{d}" fill="none" stroke="{c["acc"]}" stroke-width="{p[2]}" stroke-linecap="round"/>')
        elif kind == 'dark':
            out.append(f'<path d="{d}" fill="{c["edge"]}" stroke="none"/>')
        elif kind == 'bar':
            w = p[2]
            out.append(f'<path d="{d}" fill="none" stroke="{c["edge"]}" stroke-width="{fmt(w + 1.8)}" stroke-linecap="round"/>')
            out.append(f'<path d="{d}" fill="none" stroke="{c["acc"]}" stroke-width="{fmt(w)}" stroke-linecap="round"/>')
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width="45" height="45">'
            '<g stroke-linejoin="round">' + ''.join(out) + '</g></svg>\n')


# ---------------------------------------------------------------- Art Deco: steps, fans, gold

def deco_base(top_half):
    """Stepped base whose top step is top_half wide; returns right-half points from (top_half, 35.5)."""
    return [(top_half, 35.5), (10, 35.5), (10, 37.5), (12, 37.5), (12, 40), (0, 40)]


def deco_base_band():
    return acc(f'M {fmt(CX - 10)} 35.5 L {fmt(CX + 10)} 35.5 L {fmt(CX + 10)} 37.5 L {fmt(CX - 10)} 37.5 Z')


def deco_collar(half, y0, y1):
    return acc(f'M {fmt(CX - half)} {fmt(y0)} L {fmt(CX + half)} {fmt(y0)} L {fmt(CX + half)} {fmt(y1)} L {fmt(CX - half)} {fmt(y1)} Z')


def octagon(cx, cy, r):
    return poly([(cx + r * math.cos(math.radians(22.5 + 45 * i)), cy + r * math.sin(math.radians(22.5 + 45 * i))) for i in range(8)])


def diamond(cx, cy, w, h):
    return poly([(cx, cy - h), (cx + w, cy), (cx, cy + h), (cx - w, cy)])


def deco():
    s = {}
    s['P'] = [
        body(sym_poly([(0, 27), (5, 27), (7.5, 35.5)] + deco_base(7.5)[1:])),
        deco_base_band(), deco_collar(7, 25, 27.2),
        body(octagon(CX, 18.5, 6.4)), acc(diamond(CX, 18.5, 1.6, 3.6)),
    ]
    s['R'] = [
        body(sym_poly([(0, 6.5), (3, 6.5), (3, 9), (7, 9), (7, 6.5), (11, 6.5), (11, 12.5), (8, 15.5)]
                      + deco_base(8))),
        deco_base_band(), deco_collar(8, 15.5, 17.5),
        line(f'M {fmt(CX)} 19.5 L {fmt(CX)} 33.5'), line(f'M {fmt(CX - 3.5)} 19.5 L {fmt(CX - 3.5)} 33.5'),
        line(f'M {fmt(CX + 3.5)} 19.5 L {fmt(CX + 3.5)} 33.5'),
    ]
    s['B'] = [
        body(sym_poly([(0, 29), (4, 29), (7, 35.5)] + deco_base(7)[1:])),
        deco_base_band(),
        body(sym_poly([(0, 6), (5.5, 12), (7, 19.5), (4.5, 27), (0, 27)])),
        deco_collar(6.5, 27, 29.2),
        acc(poly([(24.6, 11.8), (26.2, 13.4), (21.6, 20.6), (20, 19)])),
        acc(diamond(CX, 4.2, 1.7, 2.2)),
    ]
    knight = [(12.5, 35.5), (18.5, 26.5), (13, 25), (8, 23.5), (7.5, 19.5), (17, 9), (18.5, 3.5), (21.5, 8.2),
              (26, 8), (31.5, 14), (34, 24), (33, 35.5)]
    s['N'] = [
        body(poly(knight)),
        line('M 24.5 10.5 L 29.5 15.5 L 31.8 24 L 31.2 33.5', 1.6),
        line('M 21 11.5 L 26 16.5', 1.2), line('M 23 19 L 28.5 24.5', 1.2),
        acc(diamond(16.3, 14.2, 1.4, 1.4)), dark(circle(10.3, 21.3, 0.9)),
        body(sym_poly([(0, 35.5)] + deco_base(11)[0:1] + deco_base(11)[1:])),
        deco_base_band(),
    ]
    # Queen: a sunburst fan.
    # Rays alternate long and short every 15 degrees, from straight up to 60 degrees out.
    cyq = 23
    fan_pts = [(15.5 * math.sin(math.radians(a)) if a else 0, cyq - (15.5 if i % 2 == 0 else 9.5) * math.cos(math.radians(a)))
               for i, a in enumerate(range(0, 61, 15))]
    fan_pts = [((15.5 if i % 2 == 0 else 9.5) * math.sin(math.radians(a)), y) for i, (a, (_, y)) in enumerate(zip(range(0, 61, 15), fan_pts))]
    fan_pts += [(4.5, 22), (0, 22)]
    s['Q'] = [
        body(sym_poly([(0, 24), (4.5, 24), (8, 35.5)] + deco_base(8)[1:])),
        deco_base_band(),
        body(sym_poly(fan_pts)),
        acc(f'M {fmt(CX - 5.5)} 22 A 5.5 5.5 0 0 1 {fmt(CX + 5.5)} 22 Z'),
        line(f'M {fmt(CX)} 16.5 L {fmt(CX)} 11', 1.2),
        line(f'M {fmt(CX + 3.4)} 17.8 L {fmt(CX + 6.4)} 13.3', 1.2), line(f'M {fmt(CX - 3.4)} 17.8 L {fmt(CX - 6.4)} 13.3', 1.2),
        deco_collar(7, 22, 24.2),
    ]
    s['K'] = [
        body(sym_poly([(0, 23), (5, 23), (8, 35.5)] + deco_base(8)[1:])),
        deco_base_band(),
        body(sym_poly([(0, 9), (3.5, 9), (3.5, 11), (6, 11), (6, 13), (8.5, 13), (6, 21), (0, 21)])),
        line(f'M {fmt(CX)} 13.5 L {fmt(CX)} 19.5', 1.3), line(f'M {fmt(CX - 3)} 14 L {fmt(CX - 2.5)} 19.5', 1.3),
        line(f'M {fmt(CX + 3)} 14 L {fmt(CX + 2.5)} 19.5', 1.3),
        deco_collar(7.5, 21, 23.2),
        acc(sym_poly([(0, 1.5), (1.5, 1.5), (1.5, 3.5), (4, 3.5), (4, 5.5), (1.5, 5.5), (1.5, 9), (0, 9)])),
    ]
    return s


# ---------------------------------------------------------------- Art Nouveau: curves, buds, leaves

NV_BASE = [('C', (7, 33.8), (12, 34.5), (12.5, 37.5)), ('L', (12.5, 40)), ('L', (0, 40))]


def nv_leaves(y):
    leaf = f'M 21.6 {fmt(y + 3)} C 18 {fmt(y + 2)} 15.5 {fmt(y)} 15 {fmt(y - 2.5)} C 18 {fmt(y - 2)} 20.6 {fmt(y)} 21.6 {fmt(y + 3)} Z'
    right = f'M 23.4 {fmt(y + 3)} C 27 {fmt(y + 2)} 29.5 {fmt(y)} 30 {fmt(y - 2.5)} C 27 {fmt(y - 2)} 24.4 {fmt(y)} 23.4 {fmt(y + 3)} Z'
    return [acc(leaf), acc(right)]


def nv_whiplash():
    return line('M 13.5 37.2 C 17 35.6 19.5 37.6 22.5 36.4 C 25.5 37.6 28 35.6 31.5 37.2', 1.2)


def nouveau():
    s = {}
    s['P'] = [
        body(sym((0, 10), [('C', (4, 13), (6.5, 17), (5.5, 20.5)), ('C', (4.8, 23), (2.8, 24), (2.5, 25)),
                           ('C', (2.5, 28), (4, 30), (5, 31))] + NV_BASE)),
        *nv_leaves(25.5), nv_whiplash(),
        line('M 23.5 12.5 C 21.5 15.5 21.5 19.5 22.8 22.5', 1.2),
    ]
    s['R'] = [
        body(sym((0, 7), [('C', (1.5, 7), (2.5, 8), (2.5, 10)), ('C', (2.5, 11.6), (5.5, 11.6), (5.5, 10)),
                          ('C', (5.5, 7.6), (6.5, 7), (8, 7)), ('L', (10.5, 7)),
                          ('C', (11.4, 7.4), (11.2, 8.6), (10.6, 9.6)), ('C', (9, 12), (7.5, 13.5), (7.5, 16.5)),
                          ('L', (7.5, 29)), ('C', (7.5, 32), (12, 34), (12.5, 37.5)), ('L', (12.5, 40)), ('L', (0, 40))])),
        acc('M 20 25 L 20 20 A 2.5 2.5 0 0 1 25 20 L 25 25 Z'),
        line('M 16.5 31.5 C 18.5 27.5 15.8 23 17.4 18', 1.2), line('M 28.5 31.5 C 26.5 27.5 29.2 23 27.6 18', 1.2),
        line('M 15.5 15.2 C 19 13.6 26 13.6 29.5 15.2', 1.2), nv_whiplash(),
    ]
    s['B'] = [
        body(sym((0, 6), [('C', (4, 9), (7.5, 14), (6.5, 19.5)), ('C', (6, 23), (3.5, 25), (2, 26)),
                          ('C', (2, 29), (4, 31), (5.5, 32)), ('C', (8, 34), (12, 34.5), (12.5, 37.5)),
                          ('L', (12.5, 40)), ('L', (0, 40))])),
        acc(circle(CX, 4.6, 1.7)),
        line('M 26 11 C 23.5 14 21.8 17.5 21.8 21.5', 1.6),
        *nv_leaves(27), nv_whiplash(),
    ]
    s['N'] = [
        body('M 12.5 36 C 14 30 18 28 18.5 25.5 C 15 25.5 12 25 9 23.5 C 7.4 22.6 6.8 20.5 8 19 '
             'C 11 15 14 11 17 9 L 17.6 3.8 C 19.6 5.4 21 7 21.6 8.5 C 27 8.5 32 12 33.5 19 '
             'C 35 25 33 31 33.5 36 Z'),
        line('M 22.5 10.5 C 27 11.5 30 14.5 31 19.5 C 31.6 24 30 28 31 33', 1.5),
        line('M 25.5 12 C 28 13.5 27.6 16.3 25.3 15.8', 1.2), line('M 29.4 17.6 C 31 20 30 22.3 27.8 21.8', 1.2),
        line('M 29.6 24.5 C 31 27 29.8 29.3 27.8 28.6', 1.2),
        acc('M 14.4 14.6 C 15.4 13.2 17 12.9 18 13.4 C 17 14.6 15.6 15 14.4 14.6 Z'),
        dark(circle(10.4, 21.2, 0.9)),
        body('M 10 40 L 10 37.5 C 11 35.5 14 35 22.5 35 C 31 35 34 35.5 35 37.5 L 35 40 Z'),
        nv_whiplash(),
    ]
    s['Q'] = [
        body(sym((0, 6), [('C', (2, 8), (3, 10), (3, 13)), ('C', (4, 11), (5.5, 9), (7, 8)),
                          ('C', (7.5, 10.5), (8, 12.5), (8, 15)), ('C', (9, 13.5), (10.5, 12), (11.5, 11)),
                          ('C', (11.5, 16), (8, 20), (5, 23)), ('C', (6.5, 23.5), (6.5, 25), (5, 25.5)),
                          ('C', (4, 28), (4.5, 30.5), (6, 32)), ('C', (8, 34), (12, 34.5), (12.5, 37.5)),
                          ('L', (12.5, 40)), ('L', (0, 40))])),
        acc(circle(CX, 5.3, 1.5)), acc(circle(CX + 7, 7.6, 1.3)), acc(circle(CX - 7, 7.6, 1.3)),
        acc(circle(CX + 11.6, 10.6, 1.2)), acc(circle(CX - 11.6, 10.6, 1.2)),
        line(f'M {fmt(CX)} 9.5 L {fmt(CX)} 19', 1.2),
        line('M 26.6 12 C 26.4 15.5 25 18.6 23 21', 1.2), line('M 18.4 12 C 18.6 15.5 20 18.6 22 21', 1.2),
        line('M 17.6 24.3 C 20 23.4 25 23.4 27.4 24.3', 1.4), nv_whiplash(),
    ]
    s['K'] = [
        bar('M 22.5 10 L 22.5 2.8', 1.8), bar('M 19 5.8 C 20.5 4.8 24.5 4.8 26 5.8', 1.8),
        body(sym((0, 10), [('C', (3, 10), (6, 11), (7.5, 13)), ('C', (8.8, 15), (8, 19), (5, 22.5)),
                           ('C', (6.5, 23), (6.5, 24.5), (5, 25)), ('C', (4, 28), (4.5, 30.5), (6, 32)),
                           ('C', (8, 34), (12, 34.5), (12.5, 37.5)), ('L', (12.5, 40)), ('L', (0, 40))])),
        line('M 17 14.6 C 19 12.3 26 12.3 28 14.6', 1.3),
        line('M 18.2 20.5 C 16.5 18 18 15.5 20 16.5', 1.2), line('M 26.8 20.5 C 28.5 18 27 15.5 25 16.5', 1.2),
        line('M 17.6 23.8 C 20 22.9 25 22.9 27.4 23.8', 1.4), nv_whiplash(),
    ]
    return s


# ---------------------------------------------------------------- Gothic: lancets, spires, crimson

def g_plinth(top_half):
    return [(top_half, 35.5), (11, 35.5), (12.5, 37), (12.5, 40), (0, 40)]


def lancet(cx, top, bottom, half):
    """A pointed-arch window."""
    spring = top + half * 1.6
    return (f'M {fmt(cx - half)} {fmt(bottom)} L {fmt(cx - half)} {fmt(spring)} '
            f'Q {fmt(cx - half)} {fmt(top + half * 0.4)} {fmt(cx)} {fmt(top)} '
            f'Q {fmt(cx + half)} {fmt(top + half * 0.4)} {fmt(cx + half)} {fmt(spring)} '
            f'L {fmt(cx + half)} {fmt(bottom)} Z')


def g_band(half, y0, y1):
    return acc(f'M {fmt(CX - half)} {fmt(y0)} L {fmt(CX + half)} {fmt(y0)} L {fmt(CX + half)} {fmt(y1)} L {fmt(CX - half)} {fmt(y1)} Z')


def g_plinth_line():
    return line(f'M {fmt(CX - 11.5)} 38.2 L {fmt(CX + 11.5)} 38.2', 1.1)


def gothic():
    s = {}
    s['P'] = [
        body(sym((0, 9), [('C', (3.5, 11), (6, 14.5), (6.5, 19)), ('L', (6, 21)),
                          ('C', (7, 25), (8, 30), (9, 35.5))] + [('L', p) for p in g_plinth(9)[1:]])),
        acc(lancet(CX, 13, 21, 2.6)),
        line(f'M {fmt(CX)} 23.5 L {fmt(CX)} 34', 1.1), line(f'M {fmt(CX - 3.2)} 24.5 L {fmt(CX - 4.3)} 34', 1.1),
        line(f'M {fmt(CX + 3.2)} 24.5 L {fmt(CX + 4.3)} 34', 1.1), g_plinth_line(),
    ]
    s['R'] = [
        body(sym_poly([(0, 6), (2.5, 6), (2.5, 9.5), (6, 9.5), (6, 6), (10.5, 6), (10.5, 11), (8, 13.5),
                       (8, 33), (10, 33)] + g_plinth(10))),
        line(f'M {fmt(CX - 8)} 13.5 L {fmt(CX + 8)} 13.5', 1.1),
        acc(lancet(CX, 15.5, 28, 2.4)), line(f'M {fmt(CX - 8)} 33 L {fmt(CX + 8)} 33', 1.1), g_plinth_line(),
    ]
    s['B'] = [
        body(sym_poly([(0, 26.5), (5, 26.5), (6.2, 30.5), (9, 35.5)] + g_plinth(9)[1:])),
        body(sym((0, 5), [('C', (4, 8), (7.5, 13), (7, 18.5)), ('L', (5.5, 24)), ('L', (0, 24))])),
        g_band(7.5, 24, 26.6),
        bar(f'M {fmt(CX)} 9.5 L {fmt(CX)} 20.5', 1.4), bar(f'M {fmt(CX - 3.2)} 13.3 L {fmt(CX + 3.2)} 13.3', 1.4),
        acc(circle(CX, 3.8, 1.4)), g_plinth_line(),
    ]
    knight = [(12.5, 35.5), (18.5, 26.5), (13, 25), (8, 23.5), (7.5, 19.5), (12.6, 13.4), (8.6, 9.2), (15, 11.4),
              (17, 9), (18.5, 3.5), (21.5, 8.2), (24.5, 5.2), (25.8, 8.6), (29.2, 7.8), (29.2, 11.6), (32.8, 12.4),
              (31.8, 16.2), (35, 19.2), (33.6, 24), (34, 35.5)]
    s['N'] = [
        body(poly(knight)),
        line('M 17.4 11.2 L 9.8 20.2', 1.4), line('M 19.8 14.4 L 12.6 22.6', 1.1),
        acc(poly([(14, 15.6), (17.6, 14.4), (17.2, 15.6), (14.4, 16.4)])), dark(circle(10.3, 21.4, 0.9)),
        line('M 22.6 11 L 30.6 18.4 L 31.8 33.6', 1.3),
        body(sym_poly([(0, 35.5), (11, 35.5), (12.5, 37), (12.5, 40), (0, 40)])), g_plinth_line(),
    ]
    s['Q'] = [
        body(sym_poly([(0, 24.5), (5, 24.5), (6.4, 30), (9, 35.5)] + g_plinth(9)[1:])),
        body(sym_poly([(0, 2.5), (1.6, 9.5), (3.6, 9.5), (5.2, 5), (6.6, 10.2), (8.4, 10.2), (10.8, 6), (9.8, 13),
                       (8, 15.5), (5.5, 22), (0, 22)])),
        acc(circle(CX, 2.6, 1.3)), acc(circle(CX + 5.2, 5, 1.1)), acc(circle(CX - 5.2, 5, 1.1)),
        acc(circle(CX + 10.8, 6, 1.1)), acc(circle(CX - 10.8, 6, 1.1)),
        acc(lancet(CX, 12, 20, 1.6)), acc(lancet(CX - 4.6, 13.5, 19.5, 1.2)), acc(lancet(CX + 4.6, 13.5, 19.5, 1.2)),
        g_band(7.5, 22, 24.6), g_plinth_line(),
    ]
    s['K'] = [
        bar(f'M {fmt(CX)} 11 L {fmt(CX)} 2.4', 1.7), bar(f'M {fmt(CX - 4.2)} 5.6 L {fmt(CX + 4.2)} 5.6', 1.7),
        acc(circle(CX, 1.8, 1.2)), acc(circle(CX - 4.6, 5.6, 1.2)), acc(circle(CX + 4.6, 5.6, 1.2)),
        body(sym_poly([(0, 24.5), (5, 24.5), (6.4, 30), (9, 35.5)] + g_plinth(9)[1:])),
        body(sym((0, 11), [('C', (3, 11), (7, 12), (8.2, 14.5)), ('L', (8, 15.5)), ('L', (5.5, 22)), ('L', (0, 22))])),
        acc(lancet(CX, 13.5, 20.5, 1.7)), acc(lancet(CX - 4.4, 15, 20, 1.2)), acc(lancet(CX + 4.4, 15, 20, 1.2)),
        g_band(7.5, 22, 24.6), g_plinth_line(),
    ]
    return s


SETS = {
    'artdeco': (deco, {'w': {'main': '#f4ecd6', 'acc': '#c39b2f', 'edge': '#1c1a17'},
                       'b': {'main': '#1f1f25', 'acc': '#d9b445', 'edge': '#050506'}}),
    'artnouveau': (nouveau, {'w': {'main': '#f4ecd8', 'acc': '#6f8f4e', 'edge': '#2b2b26'},
                             'b': {'main': '#26332b', 'acc': '#c98450', 'edge': '#0b100d'}}),
    'gothic': (gothic, {'w': {'main': '#ebe5d7', 'acc': '#8e1f2e', 'edge': '#1a1414'},
                        'b': {'main': '#1d1a20', 'acc': '#b8323f', 'edge': '#000000'}}),
}

if __name__ == '__main__':
    for name, (draw, colours) in SETS.items():
        folder = OUT / name
        folder.mkdir(parents=True, exist_ok=True)
        pieces = draw()
        for side in 'wb':
            for code, parts in pieces.items():
                (folder / f'{side}{code}.svg').write_text(render(parts, colours[side]), encoding='utf-8')
        print('wrote', folder)
