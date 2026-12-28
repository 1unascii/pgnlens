"""Merge built course lines (from build_course_lines.py) into public/data/tutorials.json.

    python scripts/merge_course_lines.py <tutorials.json> <built lines.json> scripts/course_edits <course id> [--todo]

scripts/course_edits/<id>.edits.json fixes up the built lines before merging:
  keep_old  ids of hand-written lines to keep      drop     built line numbers to leave out
  replace   {n: {moves}} to replace a line        names    {n: name} line names
  add       extra lines {id, name, moves}
  ids       {n: old line id}: the built line takes over that old line's id and place, so
            progress on it is kept (e.g. a longer version of a hand-written line)
Notes are keyed by position + move, so a note written once is reused wherever that move is
played from that position (also across transpositions and other courses).
--todo lists the moves that still have no note, numbered, and saves the numbering in
<id>.todo.json; <id>.notes.txt then holds "<number> <note>" lines that the merge picks up.
"""
import json, sys, re
from pathlib import Path
import chess
tut_path, lines_path, cdir, cid = sys.argv[1:5]
todo_mode = '--todo' in sys.argv
tut = json.loads(Path(tut_path).read_text(encoding='utf-8'))
built = json.loads(Path(lines_path).read_text(encoding='utf-8'))[cid]
cdir = Path(cdir)
edits = json.loads((cdir / f'{cid}.edits.json').read_text(encoding='utf-8')) if (cdir / f'{cid}.edits.json').exists() else {}
notes_path = cdir / f'{cid}.notes.json'
notes = json.loads(notes_path.read_text(encoding='utf-8')) if notes_path.exists() else {}
_fen = {}
def key(mv, i):
    pre = tuple(mv[:i])
    if pre not in _fen:
        b = chess.Board()
        for x in pre: b.push_san(x)
        _fen[pre] = ' '.join(b.fen().split(' ')[:4])
    return _fen[pre] + '|' + mv[i]
txt = cdir / f'{cid}.notes.txt'
todo_file = cdir / f'{cid}.todo.json'
if txt.exists() and todo_file.exists():
    order = json.loads(todo_file.read_text(encoding='utf-8'))
    for row in txt.read_text(encoding='utf-8').splitlines():
        if not row.strip(): continue
        n, note = row.split(' ', 1)
        if int(n) < len(order): notes[order[int(n)]] = note.strip()
known = {}
for c in tut['courses']:
    for l in c['lines']:
        mv = [m[0] for m in l['moves']]
        for i, (s, n) in enumerate(l['moves']):
            if n: known.setdefault(key(mv, i), n)
known.update(notes)
course = next((c for c in tut['courses'] if c['id'] == cid), None)
spec = built['spec']
if course is None:
    course = {'id': cid, 'name': edits.get('name', spec['name']), 'side': spec['side'], 'about': edits.get('about', ''), 'lines': []}
    tut['courses'].append(course)
if 'about' in edits: course['about'] = edits['about']
if 'name' in edits: course['name'] = edits['name']
keep = edits.get('keep_old')
old = [l for l in course['lines'] if keep is None or l['id'] in keep]
orig_pos = {l['id']: i for i, l in enumerate(course['lines'])}
taken = set(edits.get('ids', {}).values())
new = []
for idx, l in enumerate(built['lines']):
    if idx in edits.get('drop', []): continue
    moves = edits.get('replace', {}).get(str(idx), {}).get('moves', l['moves'])
    name = edits.get('names', {}).get(str(idx), l['name'])
    new.append({'id': edits.get('ids', {}).get(str(idx), l['slug']), 'name': name, 'moves': moves})
for a in edits.get('add', []): new.append(dict(a))
gen_ids = {l['id'] for l in new}
old = [l for l in old if l['id'] not in gen_ids and not any(l['id'].startswith(g + '-') and l['id'][len(g) + 1:].isdigit() for g in gen_ids)]
ids = {l['id'] for l in old}
for l in new:
    base = l['id']; n = 2
    while l['id'] in ids: l['id'] = f'{base}-{n}'; n += 1
    ids.add(l['id'])
missing = []; seen = set(); readable = {}
out = []
for l in new:
    b = chess.Board()
    for s in l['moves']: b.push_san(s)
    mv = l['moves']
    pairs = []
    for i in range(len(mv)):
        k = key(mv, i)
        if k not in known and k not in seen: missing.append(k); readable[k] = ' '.join(mv[:i]) + ' | ' + mv[i]
        seen.add(k)
        pairs.append([mv[i], known.get(k, '')])
    out.append({'id': l['id'], 'name': l['name'], 'moves': pairs})
names = [l['name'] for l in old + out]
dups = {n for n in names if names.count(n) > 1}
if todo_mode:
    for l in new: print(l['id'], '|', l['name'], '|', ' '.join(l['moves']))
    print('DUP NAMES', dups)
    print('MISSING', len(missing))
    order = json.loads(todo_file.read_text(encoding='utf-8')) if todo_file.exists() else []
    for k in missing:
        if k not in order: order.append(k)
    todo_file.write_text(json.dumps(order), encoding='utf-8')
    for k in missing: print(order.index(k), readable[k])
    sys.exit()
assert not dups, dups
course['lines'] = old + [l for l in out if l['id'] not in taken]
for l in sorted((l for l in out if l['id'] in taken), key=lambda l: orig_pos.get(l['id'], 10**6)):
    course['lines'].insert(min(orig_pos.get(l['id'], 10**6), len(course['lines'])), l)
# A course teaches one move per position: two lines that reach the same position (by any move
# order) must play the same move there on your turn.
learner = chess.WHITE if course['side'] == 'white' else chess.BLACK
taught = {}
for l in course['lines']:
    b = chess.Board()
    for san, _ in l['moves']:
        if b.turn == learner:
            taught.setdefault(' '.join(b.fen().split(' ')[:4]), {}).setdefault(san, []).append(l['id'])
        b.push_san(san)
clashes = {k: v for k, v in taught.items() if len(v) > 1}
if clashes:
    for k, v in clashes.items():
        print('TWO MOVES IN ONE POSITION', k, '|', ' ; '.join(f"{san}: {', '.join(ids)}" for san, ids in v.items()))
    sys.exit(f'{cid}: {len(clashes)} positions with more than one move for you; fix the lines first')
def dump(t):
    d = lambda x: json.dumps(x, ensure_ascii=False)
    o = ['{', '  "courses": [']
    for ci, c in enumerate(t['courses']):
        o += ['    {', f'      "id": {d(c["id"])},', f'      "name": {d(c["name"])},', f'      "side": {d(c["side"])},', f'      "about": {d(c["about"])},', '      "lines": [']
        for li, l in enumerate(c['lines']):
            o += ['        {', f'          "id": {d(l["id"])},', f'          "name": {d(l["name"])},', '          "moves": [']
            o += [f'            {d(m)}' + (',' if mi < len(l['moves']) - 1 else '') for mi, m in enumerate(l['moves'])]
            o += ['          ]', '        }' + (',' if li < len(c['lines']) - 1 else '')]
        o += ['      ]', '    }' + (',' if ci < len(t['courses']) - 1 else '')]
    return '\n'.join(o + ['  ]', '}']) + '\n'
Path(tut_path).write_text(dump(tut), encoding='utf-8')
print(cid, len(course['lines']), 'lines;', len(missing), 'moves without notes')
