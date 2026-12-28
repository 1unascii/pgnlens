// Copy the browser Stockfish (stockfish.js 18, "lite single" build) and its GPL licence from
// node_modules into public/stockfish/ before each build. public/stockfish/ is gitignored; this
// keeps the served engine and its Copying.txt in step with package.json.
import { copyFileSync, existsSync, mkdirSync } from 'fs'
import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const src = resolve(root, 'node_modules/stockfish')
const out = resolve(root, 'public/stockfish')
if (!existsSync(src)) {
    console.error('node_modules/stockfish is missing: run npm install')
    process.exit(1)
}
mkdirSync(out, { recursive: true })
copyFileSync(resolve(src, 'bin/stockfish-18-lite-single.js'), resolve(out, 'stockfish.js'))
copyFileSync(resolve(src, 'bin/stockfish-18-lite-single.wasm'), resolve(out, 'stockfish.wasm'))
copyFileSync(resolve(src, 'Copying.txt'), resolve(out, 'Copying.txt'))
console.log('Stockfish and its licence copied to public/stockfish/')
