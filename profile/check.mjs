import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import sharp from 'sharp';

const root = new URL('../', import.meta.url);
const folder = new URL('profile/cards/', root);
const readme = await readFile(new URL('README.md', root), 'utf8');
const referenced = new Set([...readme.matchAll(/(?:srcset|src)="profile\/cards\/([^"]+)"/gu)].map((match) => match[1]));
const names = (await readdir(folder)).filter((name) => name.endsWith('.svg'));
assert.deepEqual(new Set(names), referenced, 'README references must match the SVG files');
for (const row of readme.matchAll(/<picture>(.*?)<\/picture>/gu)) {
  assert.match(row[1], /prefers-color-scheme: dark/u);
  assert.match(row[1], /prefers-color-scheme: light/u);
  assert.match(row[1], /<img alt="[^"]+" width="(?:100|49|23)%"/u);
}
for (const name of names) {
  const svg = await readFile(new URL(name, folder), 'utf8');
  assert.doesNotMatch(svg, /<(script|image|foreignObject|a)\b|(?:href|src)="https?:/iu, name);
  assert.match(svg, /@keyframes/u, name);
  assert.match(svg, /prefers-reduced-motion:reduce/u, name);
  assert.match(svg, /data:font\/woff2;base64,/u, name);
  const image = sharp(Buffer.from(svg));
  const { width, height, format } = await image.metadata();
  assert.equal(format, 'svg', name);
  assert.ok([1280, 630, 296].includes(width) && height > 0, name);
  await image.resize({ width: 320 }).png().toBuffer();
}
console.log(`Validated and rasterized ${names.length} SVGs, and checked all README image references.`);
