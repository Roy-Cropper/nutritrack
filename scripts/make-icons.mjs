// Regenerates PNG app icons from scripts/icon.svg using ImageMagick (`magick`).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';

const src = 'scripts/icon.svg';
const svg = readFileSync(src, 'utf8');
copyFileSync(src, 'public/favicon.svg');

// Maskable variant: full-bleed background and the mark scaled into the 80% safe zone.
const maskable = svg
  .replace('rx="112"', 'rx="0"')
  .replace('<g id="mark">', '<g id="mark" transform="translate(256 256) scale(0.78) translate(-256 -256)">');
writeFileSync('scripts/.maskable.svg', maskable);

const run = (input, size, out) =>
  execFileSync('magick', ['-background', 'none', '-density', '384', input, '-resize', `${size}x${size}`, out]);

run(src, 192, 'public/pwa-192.png');
run(src, 512, 'public/pwa-512.png');
run('scripts/.maskable.svg', 512, 'public/pwa-maskable-512.png');
run('scripts/.maskable.svg', 180, 'public/apple-touch-icon.png');
console.log('Icons written to public/');
