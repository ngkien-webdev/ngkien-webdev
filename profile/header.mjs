import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../', import.meta.url));
const defaultPhotoSize = 40;
const pixelFont = {
  A: '0E11111F111111', B: '1E11111E11111E', C: '0F10101010100F',
  D: '1E11111111111E', E: '1F10101E10101F', F: '1F10101E101010',
  G: '0F10101711110F', H: '1111111F111111', I: '0E04040404040E',
  J: '0702020212120C', K: '11121418141211', L: '1010101010101F',
  M: '111B1515111111', N: '11191915131311', O: '0E11111111110E',
  P: '1E11111E101010', Q: '0E11111115120D', R: '1E11111E141211',
  S: '0F10100E01011E', T: '1F040404040404', U: '1111111111110E',
  V: '11111111110A04', W: '11111115151B11', X: '11110A040A1111',
  Y: '11110A04040404', Z: '1F01020408101F',
  0: '0E11131519110E', 1: '040C040404040E', 2: '0E11010204081F',
  3: '1E01010601011E', 4: '02060A121F0202', 5: '1F101E0101110E',
  6: '0608101E11110E', 7: '1F010204080808', 8: '0E11110E11110E',
  9: '0E11110F01020C', '-': '0000001F000000', ' ': '00000000000000',
  '?': '0E110102040004'
};
const accents = {
  '\u0300': [[1, 0], [2, 1]], // grave
  '\u0301': [[3, 0], [2, 1]], // acute
  '\u0302': [[2, 0], [1, 1], [3, 1]], // circumflex
  '\u0303': [[1, 0], [2, 0], [3, 1]], // tilde
  '\u0306': [[1, 0], [2, 1], [3, 0]], // breve
  '\u0308': [[1, 0], [3, 0]], // diaeresis
  '\u0309': [[2, 0], [3, 0], [2, 1]], // hook above
  '\u031B': [[4, 0], [4, 1]], // horn
  '\u0323': [[2, 10]] // dot below
};

const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
})[character]);

function shadeForPlaceholder(x, y) {
  const head = ((x - 19.5) / 8.7) ** 2 + ((y - 14) / 10.3) ** 2 <= 1;
  const neck = x >= 16 && x <= 23 && y >= 21 && y <= 28;
  const shoulders = y >= 25 && ((x - 19.5) / 15.5) ** 2 + ((y - 38) / 13.5) ** 2 <= 1;
  if (!(head || neck || shoulders)) return -1;
  return Math.min(5, 1 + Math.floor((x + y * 0.52) / 10));
}

function removeBackground(pixels, photoSize) {
  const edge = [];
  const blank = new Uint8Array(pixels.length);
  for (let index = 0; index < pixels.length; index++) {
    if (pixels[index][3] < 96) blank[index] = 1;
    const x = index % photoSize;
    const y = Math.floor(index / photoSize);
    if (x === 0 || x === photoSize - 1 || y === 0 || y === photoSize - 1) edge.push(index);
  }

  const near = (first, second) => first[3] >= 96 && second[3] >= 96 &&
    Math.hypot(first[0] - second[0], first[1] - second[1], first[2] - second[2]) < 36;
  const candidates = [0, photoSize - 1, pixels.length - photoSize, pixels.length - 1];
  const dominant = candidates
    .map((index) => ({ pixel: pixels[index], covered: edge.filter((i) => near(pixels[i], pixels[index])) }))
    .sort((first, second) => second.covered.length - first.covered.length)[0];
  if (dominant.covered.length < edge.length * 0.25) return blank;

  const queue = [...dominant.covered];
  for (const index of queue) blank[index] = 1;
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head];
    const x = index % photoSize;
    const neighbors = [];
    if (x > 0) neighbors.push(index - 1);
    if (x < photoSize - 1) neighbors.push(index + 1);
    if (index >= photoSize) neighbors.push(index - photoSize);
    if (index < pixels.length - photoSize) neighbors.push(index + photoSize);
    for (const neighbor of neighbors) {
      if (!blank[neighbor] && near(pixels[neighbor], dominant.pixel)) {
        blank[neighbor] = 1;
        queue.push(neighbor);
      }
    }
  }
  // Monochrome input and tight crops can share the edge color with the subject.
  if (queue.length > pixels.length * 0.86) {
    return Uint8Array.from(pixels, (pixel) => Number(pixel[3] < 96));
  }
  return blank;
}

async function photoShades(photo, photoSize) {
  if (!photo?.path) {
    const scale = defaultPhotoSize / photoSize;
    return Array.from({ length: photoSize ** 2 }, (_, index) => shadeForPlaceholder(
      (index % photoSize) * scale, Math.floor(index / photoSize) * scale));
  }

  const path = isAbsolute(photo.path) ? photo.path : resolve(root, photo.path);
  const oriented = await sharp(await readFile(path)).autoOrient().toBuffer({ resolveWithObject: true });
  let image = sharp(oriented.data);
  if (photo.crop) {
    const { x, y, width, height } = photo.crop;
    if (![x, y, width, height].every(Number.isFinite) ||
        x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > 1.000001 || y + height > 1.000001) {
      throw new Error('photo.crop must fit inside the image with normalized x, y, width and height.');
    }
    const left = Math.floor(x * oriented.info.width);
    const top = Math.floor(y * oriented.info.height);
    const right = Math.min(oriented.info.width, Math.ceil((x + width) * oriented.info.width));
    const bottom = Math.min(oriented.info.height, Math.ceil((y + height) * oriented.info.height));
    image = image.extract({ left, top, width: right - left, height: bottom - top });
  }

  const position = photo.crop || photo.preserveBackground ? 'centre' : 'attention';
  image = image.resize(photoSize, photoSize, { fit: 'cover', position });
  if (photo.preserveBackground) image = image.sharpen({ sigma: 0.75, m1: 0.6, m2: 1.15 });
  const rgba = await image.toColourspace('srgb').ensureAlpha().raw().toBuffer();
  const pixels = Array.from({ length: photoSize ** 2 }, (_, index) => rgba.subarray(index * 4, index * 4 + 4));
  const blank = photo.preserveBackground ? pixels.map((pixel) => pixel[3] < 64) : removeBackground(pixels, photoSize);
  const luminance = pixels.map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b);
  const visible = luminance.filter((_, index) => !blank[index]).sort((first, second) => first - second);
  const low = visible[Math.floor(visible.length * 0.04)] ?? 0;
  const high = visible[Math.floor(visible.length * 0.96)] ?? 255;
  const correction = Math.max(0, 70 - (high - low)) / 2;
  return luminance.map((value, index) => blank[index] ? -1 :
    Math.min(6, Math.max(0, Math.round((value - low + correction) / (high - low + correction * 2) * 6))));
}

function nameCells(name) {
  const characters = name.trim().replace(/\s+/gu, ' ').toUpperCase().replace(/Đ/g, 'D')
    .normalize('NFD').match(/\P{M}\p{M}*/gu) ?? [];
  let offset = 1;
  let letters = 0;
  const cells = new Set();
  for (const character of characters) {
    if (character === ' ') {
      offset += 3;
      continue;
    }
    if (letters === 8) break;
    const [letter, ...marks] = Array.from(character);
    const rows = (pixelFont[letter] ?? pixelFont['?']).match(/../g);
    const pixels = rows.flatMap((row, y) => Array.from({ length: 5 }, (_, x) => (
      parseInt(row, 16) & (16 >> x) ? [x, y + 2] : null
    )).filter(Boolean));
    for (const [x, y] of [...pixels, ...marks.flatMap((mark) => accents[mark] ?? [])]) {
      cells.add(`${x + offset},${y}`);
    }
    offset += 6;
    letters++;
  }
  return cells;
}

function wrapRole(role, maximum) {
  const lines = [];
  let line = '';
  for (const word of role.trim().match(/\S+/gu) ?? []) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && Array.from(candidate).length > maximum) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const css = `
  .portrait-pixel,.name-pixel{transform-box:fill-box;transform-origin:center}
  .portrait-pixel{animation:portrait-build 12s both ease-out infinite;animation-delay:var(--delay)}
  .name-graph{animation:graph-settle 12s both ease-in-out infinite}
  .name-pixel{animation:name-build 12s both cubic-bezier(.18,.8,.25,1) infinite;animation-delay:var(--delay)}
  .name-glow{opacity:0;animation:name-sweep 12s both linear infinite}
  .header-meta{animation:header-meta 12s both ease-in-out infinite}
  @keyframes portrait-build{
    0%,97%,100%{opacity:0;transform:scale(.2)}
    9%,88%{opacity:1;transform:scale(1)}
  }
  @keyframes graph-settle{
    0%,99%,100%{opacity:.72}
    18%,87%{opacity:.12}
  }
  @keyframes name-build{
    0%,7%,96%,100%{opacity:0;transform:scale(.26)}
    15%,87%{opacity:1;transform:scale(1)}
  }
  @keyframes name-sweep{
    0%,22%{opacity:0;transform:translateX(-240px)}
    24%{opacity:.78}
    34%{opacity:.72}
    36%,100%{opacity:0;transform:translateX(960px)}
  }
  @keyframes header-meta{
    0%,8%,97%,100%{opacity:0}
    18%,90%{opacity:1}
  }
`;

export async function header(config, theme) {
  const { name, role = '', location, username, photo } = config;
  const photoSize = photo?.gridSize ?? defaultPhotoSize;
  if (!Number.isInteger(photoSize) || photoSize < 16 || photoSize > 80) {
    throw new Error('photo.gridSize must be a whole number from 16 to 80.');
  }
  const photoFrame = 376;
  const step = photoFrame / photoSize;
  const square = (step * 0.89).toFixed(2);
  const radius = (step * 0.14).toFixed(2);
  const photoX = 27;
  const photoY = 22;
  const shades = await photoShades(photo, photoSize);
  const palette = photo?.preserveBackground && theme.scenePortrait ? theme.scenePortrait : theme.portrait;
  const matches = nameCells(name);
  const portrait = [];
  const graph = [];
  const letters = [];
  const clip = [];
  const text = [];
  let seed = 19;

  for (const [index, shade] of shades.entries()) {
    if (shade < 0) continue;
    const x = index % photoSize;
    const y = Math.floor(index / photoSize);
    const delay = ((x * 0.52 + y * 0.48) / (photoSize - 1)).toFixed(3);
    const pixelX = (photoX + x * step).toFixed(2);
    const pixelY = (photoY + y * step).toFixed(2);
    portrait.push(`<rect class="portrait-pixel" style="--delay:${delay}s" x="${pixelX}" y="${pixelY}" width="${square}" height="${square}" rx="${radius}" fill="${palette[shade]}"/>`);
  }

  for (let y = 0; y < 11; y++) {
    for (let x = 0; x < 53; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const choice = seed % 31;
      const level = choice < 16 ? 0 : choice < 22 ? 1 : choice < 26 ? 2 : choice < 30 ? 3 : 4;
      const attributes = `x="${448 + x * 14.75}" y="${71 + y * 16}" width="12.8" height="13" rx="2"`;
      graph.push(`<rect ${attributes} fill="${theme.levels[level]}"/>`);
      if (matches.has(`${x},${y}`)) {
        const delay = (x * 0.024 + y * 0.015).toFixed(3);
        letters.push(`<rect ${attributes} class="name-pixel" style="--delay:${delay}s" fill="url(#name-ink)"/>`);
        clip.push(`<rect ${attributes}/>`);
      }
    }
  }

  let fontSize = 23;
  let lines = wrapRole(role, 54);
  while (lines.length > 2 && fontSize > 14) {
    fontSize--;
    lines = wrapRole(role, Math.floor(760 / (fontSize * 0.61)));
  }
  const spacing = fontSize + 8;
  for (const [index, line] of lines.entries()) {
    const length = Array.from(line).length * fontSize * 0.601;
    const fit = length > 760 ? ' textLength="760" lengthAdjust="spacingAndGlyphs"' : '';
    text.push(`<text x="448" y="${292 + index * spacing}" font-size="${fontSize}" fill="${theme.text}"${fit}>${escape(line)}</text>`);
  }
  const locationY = Math.min(389, Math.max(350, 292 + lines.length * spacing + 13));

  const body = `
    <defs>
      <pattern id="portrait-grid" patternUnits="userSpaceOnUse" x="${photoX}" y="${photoY}" width="${step}" height="${step}">
        <rect width="${square}" height="${square}" rx="${radius}" fill="${theme.levels[0]}"/>
      </pattern>
      <clipPath id="name-mask">${clip.join('')}</clipPath>
      <linearGradient id="name-ink" gradientUnits="userSpaceOnUse" x1="448" y1="0" x2="1228" y2="0">
        <stop stop-color="#63BFFE"/>
        <stop offset=".58" stop-color="${theme.accent}"/>
        <stop offset="1" stop-color="#C5ECFF"/>
      </linearGradient>
      <linearGradient id="name-shine">
        <stop stop-color="#fff" stop-opacity="0"/>
        <stop offset=".5" stop-color="#fff" stop-opacity=".52"/>
        <stop offset="1" stop-color="#fff" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect x="${photoX - 4}" y="${photoY - 4}" width="${photoFrame + 7}" height="${photoFrame + 7}" rx="9" fill="${theme.card}" stroke="${theme.border}" stroke-width="2"/>
    <rect x="${photoX}" y="${photoY}" width="${photoFrame}" height="${photoFrame}" fill="url(#portrait-grid)"/>
    ${portrait.join('')}
    <path d="M420 30V390 M448 262H1229" fill="none" stroke="${theme.border}"/>
    <g class="name-graph" opacity=".12">${graph.join('')}</g>
    <g aria-label="${escape(name)}">${letters.join('')}</g>
    <g clip-path="url(#name-mask)">
      <rect class="name-glow" x="312" y="71" width="150" height="176" opacity="0" fill="url(#name-shine)"/>
    </g>
    <g class="header-meta">
      ${username ? `<rect x="448" y="39" width="8" height="8" rx="1" fill="${theme.accent}"/><text x="468" y="48" font-size="18" fill="${theme.secondary}">@${escape(username)}</text>` : ''}
      ${text.join('')}
      ${location ? `<path d="M449 ${locationY - 15}h12v12h-12z m4 4h4v4h-4z" fill="${theme.accent}" fill-rule="evenodd"/><text x="474" y="${locationY - 2}" font-size="19" fill="${theme.secondary}">${escape(location)}</text>` : ''}
    </g>`;

  return { body, css, width: 1280, height: 420 };
}
