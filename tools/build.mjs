// Pack the game for the web: `npm run build` (after `npm ci`) writes dist/, which GitHub Pages serves.
// The game is still written and run from the source files as they are (tools/serve.py): this only makes the
// published site quick to load. The game modules are bundled into one minified file, dist/src/main.js.
// Phaser itself is vendored as a classic script (vendor/phaser.min.js) — its UMD build does not work with
// <script type="module"> imports — so index.html loads it with a plain <script> tag and the vendor folder
// is copied into dist/ as-is. index.html, style.css, the manifest and the icons are copied unchanged.
import { build } from 'esbuild';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist');

fs.rmSync(OUT, { recursive: true, force: true });

await build({
  entryPoints: [path.join(ROOT, 'src', 'main.js')],
  outfile: path.join(OUT, 'src', 'main.js'),
  bundle: true, format: 'esm', minify: true, target: 'es2022', logLevel: 'warning',
});

// Cache-bust the bundle: GitHub Pages serves with cache-control: max-age=600, so a
// plain reload can keep handing out the previous build for minutes. Fingerprinting
// the script URL makes every deploy fetch fresh on the first reload.
const bundlePath = path.join(OUT, 'src', 'main.js');
const hash = crypto.createHash('sha256').update(fs.readFileSync(bundlePath)).digest('hex').slice(0, 8);
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
html = html.replace('src="src/main.js"', `src="src/main.js?v=${hash}"`);
fs.writeFileSync(path.join(OUT, 'index.html'), html);

for (const f of ['style.css', 'manifest.webmanifest', '.nojekyll']) {
  fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
}
fs.cpSync(path.join(ROOT, 'icons'), path.join(OUT, 'icons'), { recursive: true });
fs.cpSync(path.join(ROOT, 'vendor'), path.join(OUT, 'vendor'), { recursive: true });

const size = (f) => (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0);
console.log(`dist/: src/main.js ${size('src/main.js')} kB, vendor/phaser.min.js ${size('vendor/phaser.min.js')} kB`);