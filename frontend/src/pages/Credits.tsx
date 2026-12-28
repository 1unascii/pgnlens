import { pieceThemeName } from '../utils/chessHelpers'
import { PIECE_CREDITS } from '../utils/pieceCredits'

// Who made the things PGN Lens uses, and under which licence.

const LICENCES: Record<string, string> = {
    'GPLv2+': 'https://www.gnu.org/licenses/old-licenses/gpl-2.0.html',
    'GPLv3+': 'https://www.gnu.org/licenses/gpl-3.0.html',
    'AGPLv3+': 'https://www.gnu.org/licenses/agpl-3.0.html',
    'Apache 2.0': 'https://www.apache.org/licenses/LICENSE-2.0',
    'MIT': 'https://opensource.org/license/mit',
    'BSD-2-Clause': 'https://opensource.org/license/bsd-2-clause',
    'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
    'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
    'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
    'Şahî Chess & Shatranj Font License v1.0': 'https://github.com/TamerKaratekin/shahi-chess-shatranj-font/blob/main/LICENSE.txt',
}


function Licence({ name }: { name: string }) {
    const url = LICENCES[name]
    return url ? <a href={url} target="_blank" rel="noreferrer" className="underline">{name}</a> : <>{name}</>
}

function Credits() {
    return (
        <div className="max-w-3xl mx-auto p-8 space-y-8">
            <h1 className="text-2xl font-bold">Credits and licences</h1>

            <section className="space-y-2">
                <h2 className="text-xl font-semibold">Stockfish</h2>
                <p>
                    The analysis and the practice opponent run{' '}
                    <a href="https://stockfishchess.org/" target="_blank" rel="noreferrer" className="underline">Stockfish</a>{' '}
                    in your browser, as the WebAssembly build{' '}
                    <a href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noreferrer" className="underline">stockfish.js</a>{' '}
                    by Nathan Rugg. Stockfish is free software by the Stockfish developers, licensed under the{' '}
                    <Licence name="GPLv3+" />. You can read the licence <a href={`${import.meta.env.BASE_URL}stockfish/Copying.txt`} className="underline">here</a>,
                    and the source code is at{' '}
                    <a href="https://github.com/official-stockfish/Stockfish" target="_blank" rel="noreferrer" className="underline">github.com/official-stockfish/Stockfish</a>{' '}
                    and{' '}
                    <a href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noreferrer" className="underline">github.com/nmrugg/stockfish.js</a>.
                    The files PGN Lens serves (<code>stockfish/stockfish.js</code> and <code>stockfish/stockfish.wasm</code>)
                    are its version 18 "lite single" build (<code>stockfish-18-lite-single</code>), unchanged.
                </p>
            </section>

            <section className="space-y-2">
                <h2 className="text-xl font-semibold">Piece sets</h2>
                <p>Art Deco, Art Nouveau, Gothic and Damask are drawn for PGN Lens. The others are by:</p>
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left border-b border-gray-300 dark:border-gray-700">
                            <th className="py-1 pr-4">Set</th><th className="py-1 pr-4">Author</th><th className="py-1">Licence</th>
                        </tr>
                    </thead>
                    <tbody>
                        {PIECE_CREDITS.map(c => (
                            <tr key={c.set} className="border-b border-gray-200 dark:border-gray-800">
                                <td className="py-1 pr-4">{pieceThemeName(c.set)}</td>
                                <td className="py-1 pr-4">{c.author}</td>
                                <td className="py-1"><Licence name={c.licence} /></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <p className="text-sm">
                    These sets come from <a href="https://github.com/lichess-org/lila" target="_blank" rel="noreferrer" className="underline">Lichess</a>,
                    unchanged. The SVG files are their source.
                </p>
            </section>

            <section className="space-y-2">
                <h2 className="text-xl font-semibold">Openings and courses</h2>
                <p>
                    Opening names and the lines in the courses come from the{' '}
                    <a href="https://github.com/lichess-org/chess-openings" target="_blank" rel="noreferrer" className="underline">Lichess opening list</a>{' '}
                    and the Lichess opening explorer (games from the{' '}
                    <a href="https://database.lichess.org/" target="_blank" rel="noreferrer" className="underline">Lichess database</a>),
                    released as <Licence name="CC0 1.0" />. Thank you, Lichess.
                </p>
            </section>

            <section className="space-y-2">
                <h2 className="text-xl font-semibold">Libraries</h2>
                <ul className="list-disc pl-6">
                    <li><a href="https://github.com/jhlywa/chess.js" target="_blank" rel="noreferrer" className="underline">chess.js</a> by Jeff Hlywa, <Licence name="BSD-2-Clause" /></li>
                    <li><a href="https://github.com/Clariity/react-chessboard" target="_blank" rel="noreferrer" className="underline">react-chessboard</a> by Ryan Gregory, <Licence name="MIT" /></li>
                </ul>
            </section>

            <section className="space-y-2">
                <h2 className="text-xl font-semibold">Sounds</h2>
                <p>The board sounds are made for PGN Lens.</p>
            </section>
        </div>
    )
}

export default Credits
