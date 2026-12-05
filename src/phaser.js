// Phaser 3 is vendored as a classic script: index.html loads vendor/phaser.min.js with a
// plain <script> tag before this module runs. (Phaser's UMD bundle uses `this` for its
// global fallback, which is undefined inside <script type="module">, so we never `import`
// it directly — we just read the global it sets up. This works both from source and in the
// esbuild bundle, which only contains the game's own modules.)
export const Phaser = globalThis.Phaser;