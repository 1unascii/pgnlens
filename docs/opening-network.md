# The Opening Network

Most opening explorers show openings as a tree: start position, then 1.e4, then 1...e5, and so on. That misses two things you already noticed:

- Different move orders can reach **the same position** (the Scotch Gambit can turn into a Two Knights).
- Openings with no shared moves can share **the same idea** (Smith-Morra and Danish both leave a pawn on d4 and play c3).

The opening network keeps the tree and adds those links on top.

## What a "node" is

Every node is a **position**, not a name. Positions are compared by their FEN without the move counters, so if two move orders land on the same board with the same side to move, they are the same node. Names from the ECO files are attached to the positions that have them.

From the ECO data: about 15,500 positions, about 12,100 of them named, and 441 positions that can be reached by more than one move order.

## The four kinds of relatives

| Relation | What it means | Example |
|---|---|---|
| **Child / parent** | One move apart | Giuoco Piano → 4.Bxf7+ → Jerome Gambit |
| **Sibling** | Same parent, a different next move | Ruy Lopez, Italian Game, Scotch Game (all after 1.e4 e5 2.Nf3 Nc6) |
| **Transposition** | Same position, different move order | Scotch Gambit 4...Nf6 = Two Knights 3...Nf6 4.d4 exd4 |
| **Theme** | Same sacrifice or same idea, any opening | Jerome Gambit and Fried Liver both hit f7 |

## Walking through your examples

```mermaid
graph TD
    K["1.e4 e5 2.Nf3 Nc6"] --> RUY["Ruy Lopez 3.Bb5"]
    K --> ITA["Italian 3.Bc4"]
    K --> SCO["Scotch 3.d4"]
    ITA --> GP["Giuoco Piano 3...Bc5"]
    ITA --> TK["Two Knights 3...Nf6"]
    GP --> JER["Jerome Gambit 4.Bxf7+"]
    GP --> EVA["Evans Gambit 4.b4"]
    TK --> FL["Fried Liver 6.Nxf7"]
    SCO --> SG["Scotch Gambit 3...exd4 4.Bc4"]
    SCO --> GOR["Goring Gambit 3...exd4 4.c3"]
    SG -.->|"4...Nf6 transposes"| TK
    SG -.->|"4...Bc5 transposes"| GP
    DAN["Danish Gambit 1.e4 e5 2.d4 exd4 3.c3"]
    SM["Smith-Morra 1.e4 c5 2.d4 cxd4 3.c3"]
    SM ===|"White's d-pawn, via c3"| DAN
    DAN ===|"White's d-pawn, via c3"| GOR
    SG ===|"White's d-pawn, via Bc4"| GOR
    JER ===|"f7 strike"| FL
    SG ===|"bishop on c4 aims at f7"| EVA
```

Solid arrows are moves, dotted arrows are transpositions, thick lines are shared themes.

### Ruy Lopez, Italian, Scotch: siblings

All three start 1.e4 e5 2.Nf3 Nc6. They are the same parent position with a different third move (3.Bb5, 3.Bc4, 3.d4), so the network lists them as siblings.

### Jerome Gambit: under the Italian

Italian Game 3.Bc4 → Giuoco Piano 3...Bc5 → Jerome Gambit 4.Bxf7+. The Evans Gambit (4.b4) is its sibling, from the same Giuoco Piano position.

### Scotch Gambit: where it transposes

After 1.e4 e5 2.Nf3 Nc6 3.d4 exd4 4.Bc4:

- **4...Nf6** is exactly the Two Knights Defense after 3.Bc4 Nf6 4.d4 exd4.
- **4...Bc5** is exactly the Italian after 3.Bc4 Bc5 4.d4 exd4, and after **5.c3 Nf6** it is the Giuoco Piano line 4.c3 Nf6 5.d4 exd4.

Its siblings are the plain Scotch (4.Nxd4) and the Goring Gambit (4.c3).

The same thing happens on the Sicilian side: Smith-Morra **3...Nf6** (declining) is the Alapin position 2.c3 Nf6 3.d4 cxd4.

### The pawn-gambit families: "same pawn given up"

Detected automatically. A pawn gets captured, its owner doesn't take it back, and is still down material after that move.

The family is **which pawn was given up**. The build follows every pawn from its starting square, so it knows that the pawn taken on d4 in the Smith-Morra is the same pawn (White's d-pawn) as the one taken on d4 in the Danish, the Goring and the Scotch Gambit. All four share one family: **"white d-pawn, lost on d4"**. It doesn't matter which enemy pawn took it (cxd4 in the Smith-Morra, exd4 in the others); that is saved as extra info.

Inside a family, the move played instead of taking back is the **sub-group**:

- **c3** (offer a second pawn): Smith-Morra, Danish, Goring
- **Bc4** (develop toward f7): Scotch Gambit, Center Game von der Lasa Gambit, Philidor Morphy Gambit
- **Nf3**: Urusov Gambit, Center Game Kieseritzky, Sicilian Morphy Gambit

Some other families it found:

- **white f-pawn, lost on f4**: the King's Gambit lines
- **white c-pawn, lost on c4**: Queen's Gambit Accepted
- **white e-pawn, lost on e4**: Blackmar-Diemer
- **white b-pawn, lost on b4**: Evans Gambit (5.c3), Sicilian Wing Gambit
- **black e-pawn, lost on e5**: Budapest, Englund, Stafford, and the Petrov's 3...d6 (Black gets it back with ...Nxe4)
- **black b-pawn, lost on b5**: Benko Gambit

Giving back a pawn you won earlier doesn't count. For example, in the Petrov 3.Nxe5 d6 4.Nf3 Nxe4, White isn't sacrificing anything; material is just level again.

### The f7 family: "f7 / f2 strike"

Also detected automatically: a bishop or knight takes the f7 pawn right next to the king (or f2, for Black).

- **Bishop**: Jerome Gambit (4.Bxf7+), Lolli Gambit in the King's Gambit (5.Bxf7+), Traxler 5.Bxf7+, Legal's Trap (6.Bxf7+), Nightingale Gambit in the Ruy Lopez
- **Knight**: Fried Liver (6.Nxf7), Allgaier / Cotter in the King's Gambit, Cochrane Gambit in the Petrov, Traxler 5.Nxf7
- **Black's mirror**: Traxler 5...Bxf2+

The Lolli Attack (6.d4 in the Two Knights) doesn't actually take on f7, so it's added by hand with the note "threat".

### Every sacrifice gets a label

Nothing is thrown out. Each sacrifice is labeled by counting material (pawn 1, knight/bishop 3, rook 5, queen 9) over the ECO lines that pass through it:

| Label | Meaning | Examples |
|---|---|---|
| **gambit** | Material given up and still not back at the end of the line | Smith-Morra, Danish, Goring, Scotch Gambit, King's Gambit 3.Nf3, Evans 5.c3, Jerome, Fried Liver |
| **temporary** | Given up and won back later. The label says how many plies that took | Budapest 3...Ng4 (2 plies), Petrov 3...d6 (2), Queen's Gambit Accepted 3.Nf3 (4), Scotch Gambit Advance 5.e5 (4) |
| **tactic** | A capture that wins material outright, so nothing was really given up | Traxler 5.Nxf7 (forks queen and rook), Traxler 5.Bxf7+ Ke7, Legal's Trap 6.Bxf7+ (leads to mate) |
| **unclear** | The line stops too soon to tell | Fajarowicz 3...Ne4, Cochrane Gambit 4.Nxf7, many lines in the ECO data that end right on the gambit move |

Many positions sit on several lines, and different lines can end differently. The label is whichever answer most lines give. A tie goes to gambit, then temporary, then tactic. The full count is in the API (`outcomes`). For example, the Danish is 8 gambit, 8 temporary and 9 unclear, so it's labeled gambit.

The ECO lines for the Jerome Gambit stop right after 4.Bxf7+, too early to label. One extra line was added by hand (4...Kxf7 5.Nxe5+ Nxe5 6.d4 Bxd4 7.Qxd4) so the material count can see that White stays down.

### The bridge: "pawn sacrificed, bishop on c4 aims at f7"

This one is hand-picked. It connects the pawn gambits to the f7 family: Evans Gambit, Scotch Gambit, Goring Double Gambit (5.Bc4), Danish with 4.Bc4, and Smith-Morra with Bc4. In each one a pawn goes and the light-squared bishop lands on c4, pointed at f7, the same square the Jerome bishop gives itself up on.

## What's automatic and what's hand-made

- **Automatic** (from the ECO move lists, using python-chess): tree edges, transpositions, siblings, the f7 family, the pawn families with their sub-groups, and every gambit / temporary / tactic / unclear label.
- **Hand-made** (in `backend/eco/opening_themes.json`): the bc4 bridge theme, the Lolli Attack in the f7 family, Legal's Trap (it isn't in the ECO data), the Jerome main line, three extra move orders so the Scotch Gambit / Giuoco Piano and Smith-Morra / Alapin transpositions are always present, and "name overrides" so a search for "Smith-Morra Gambit" lands on 3.c3 and not on 2.d4 (the ECO data uses the name for both).

To add a theme or member, edit `opening_themes.json` and rebuild.

## The visual page: `/openings/network`

A family-tree view (link "Network" in the navbar).

- It starts with one thumbnail, the starting position. Click it and a row of its relatives appears underneath. Click one of those and another row opens, and so on.
- **One branch at a time.** Opening a thumbnail closes anything that was open below it on that row, so the screen doesn't fill up. Click an open thumbnail again to close it.
- **Colors** (both the line and the thumbnail outline): blue = next move, orange = transposition, purple = same idea / sacrifice, green = sibling. There's a legend at the top.
- Each row shows named openings first and only a few of each kind. "+N more" shows the rest.
- Same-idea (purple) thumbnails carry a small badge: gambit, temporary with its ply count (for example "temporary · 2 plies"), tactic, or unclear. The outline style matches: solid for gambit, dashed for temporary, double for tactic, dotted for unclear.
- The **Sacrifices** buttons (All / Gambits / Temporary / Tactics) filter the purple thumbnails. Children, siblings and transpositions are never hidden.
- The line above each row lists the families of the open position, e.g. "white d-pawn, lost on d4 (c3) · gambit".
- The search box jumps straight to an opening ("Scotch Gambit", "Jerome Gambit") and opens the whole path down to it.
- Data is fetched only when you click, one position at a time.

## How it fits the nemesis bot later

The planned nemesis bot steers you toward positions where you've blundered before. The network gives it more ways to get there:

- **Transpositions** let it reach your bad position by a move order you don't expect. If you blundered after the Two Knights, it can get there through the Scotch Gambit.
- **Themes** let it go after a weakness, not just one position. If you keep losing to Bxf7+ ideas, the f7 family lists every opening where that shot shows up, so the bot can pick whichever one fits what you play.
- **Siblings** are the backup plan. If you avoid the Ruy, the Italian and Scotch are one move away.

Each blunder position from your games can be looked up by FEN (`/api/opening-network/?fen=...`), and the bot can walk outward from there.

## Running it

From `backend/` (needs python-chess):

```
python -m game_analyzer.opening_network      # or: cd eco && python build_opening_network.py
python -m pytest game_analyzer/tests/test_opening_network.py
```

The build takes about 20 seconds and writes `backend/eco/opening_network.json` (about 3 MB). If that file is missing, the API builds the network itself on the first request.

API: `GET /api/opening-network/?name=Scotch Gambit` (or `?moves=1. e4 e5 2. Nf3` or `?fen=...`; no parameter = starting position).
