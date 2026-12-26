import { createHash } from 'node:crypto';
import * as icons from 'simple-icons';

export function escapeXml(value) {
  return String(value).replace(/[&<>"']/gu, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[character]);
}

const note = (x, y, text, color, size = 20, weight = 400) =>
  `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}">${escapeXml(text)}</text>`;
const box = (x, y, w, h, fill, radius = 3, extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" ${extra}/>`;
const event = (phase) => `class="pop" style="--delay:${(phase * 0.055).toFixed(3)}s"`;

function title(text, theme) {
  return note(32, 43, text, theme.text, 24, 600);
}

const lineIcons = {
  linkedin: '<path d="M4 9v11 M10 20V9m0 4c0-5 9-6 9 0v7 M3 4h2"/>',
  email: '<rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="m3 7 9 7 9-7"/>',
  repo: '<path d="M5 3h14v18H5zm0 14h14 M8 7h5"/>',
  arrow: '<path d="M5 19 19 5 M9 5h10v10"/>',
  tool: '<path d="m8 7-5 5 5 5m8-10 5 5-5 5m-2-13-4 16"/>',
};
const logoPaths = new Map(Object.values(icons).filter((icon) => icon?.slug)
  .map((icon) => [icon.slug, icon.path]));

function logo(slug, x, y, size, color) {
  const path = logoPaths.get(slug);
  const drawing = path
    ? `<path fill="${color}" d="${path}"/>`
    : `<g fill="none" stroke="${color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${lineIcons[slug] ?? lineIcons.tool}</g>`;
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24">${drawing}</svg>`;
}

const length = (value) => [...String(value)].length;
function wrap(value, limit, rows = 2) {
  const lines = [];
  let line = '';
  for (const word of String(value).trim().split(/\s+/u)) {
    if (!line) { line = word; continue; }
    if (length(line) + length(word) < limit) { line += ' ' + word; continue; }
    lines.push(line);
    line = word;
  }
  if (line) lines.push(line);
  return lines.slice(0, rows).map((text, index) => {
    if (length(text) <= limit && (index !== rows - 1 || lines.length <= rows)) return text;
    return [...text].slice(0, limit - 1).join('').trimEnd() + '…';
  });
}

export function about(entries, theme) {
  const newest = [...entries].sort((first, second) => second.date.localeCompare(first.date));
  const height = 94 + Math.max(1, newest.length) * 55;
  const trunk = newest.length > 1
    ? `<path class="branch" d="M49 105v${(newest.length - 1) * 55}" fill="none" stroke="${theme.levels[2]}" stroke-width="3" pathLength="1"/>`
    : '';
  const rows = newest.map(({ message, date }, index) => {
    const y = 105 + index * 55;
    const hash = createHash('sha256').update(message).digest('hex').slice(0, 7);
    const label = wrap(message, index ? 68 : 51, 1)[0] ?? '';
    return `<g ${event(index * 3)}>${box(42, y - 7, 14, 14, index ? theme.levels[3] : theme.accent)}
      ${note(76, y + 7, hash, theme.accent, 21, 650)}
      ${index === 0 ? note(185, y + 7, '(HEAD -> main)', theme.accent, 20, 600) : ''}
      ${note(index === 0 ? 382 : 185, y + 7, label, theme.text, 22)}
      <text x="1246" y="${y + 7}" text-anchor="end" fill="${theme.secondary}" font-size="20">${escapeXml(date)}</text></g>`;
  }).join('');
  const empty = newest.length ? '' : note(36, 110, 'Chưa có mục nào.', theme.secondary);
  return { width: 1280, height, body: title('git log --graph', theme) + trunk + rows + empty,
    css: '.branch{animation:branch 12s ease infinite}@keyframes branch{0%{stroke-dasharray:0 1}15%,88%{stroke-dasharray:1 0}97%,100%{stroke-dasharray:0 1}}' };
}

export function stack(tools, theme) {
  const items = tools.slice(0, 16);
  const body = items.map(({ name, icon }, index) => {
    const x = 32 + (index % 8) * 154;
    const y = 73 + Math.floor(index / 8) * 154;
    const [label] = wrap(name, 13, 1);
    return `<g class="flip" style="--delay:${index * 0.065}s;transform-origin:${x + 69}px ${y + 69}px">
      ${box(x, y, 138, 138, theme.levels[0], 12, `stroke="${theme.border}"`)}
      ${logo(icon, x + 46, y + 25, 46, theme.accent)}
      <text x="${x + 69}" y="${y + 110}" fill="${theme.text}" font-size="17" font-weight="620" text-anchor="middle">${escapeXml(label ?? name)}</text>
    </g>`;
  }).join('');
  return { width: 1280, height: 85 + 154 * Math.max(1, Math.ceil(items.length / 8)),
    body: title('Công nghệ', theme) + body,
    css: '.flip{animation:flip 12s var(--delay) both infinite}@keyframes flip{0%{opacity:0;transform:scaleX(.08)}11%,87%{opacity:1;transform:scaleX(1)}94%,100%{opacity:0;transform:scaleX(.08)}}' };
}

const languageColor = { JavaScript: '#d6a900', TypeScript: '#3178C6', HTML: '#e34c26', CSS: '#a685fa', Python: '#4b91c6', 'C++': '#e3749b' };

export function projectsHeading(theme) {
  return { width: 1280, height: 76,
    body: title('Dự án nổi bật', theme) + [0, 1, 2, 3].map((index) =>
      box(1153 + 24 * index, 28, 16, 16, theme.levels[index + 1], 3, event(index))).join('') };
}

export function project(item, theme) {
  const [name = ''] = wrap(item.name, 29, 1);
  let tagX = 32;
  const tags = item.tags.slice(0, 3).map((tag, index) => {
    const [label = ''] = wrap(tag, 13, 1);
    const width = 25 + length(label) * 11;
    const x = tagX;
    tagX += width + 8;
    return `<g ${event(8 + index * 2)}>${box(x, 173, width, 30, theme.levels[0], 4, `stroke="${theme.border}"`)}
      ${note(x + 12, 194, label, theme.secondary, 17, 600)}</g>`;
  }).join('');
  return { width: 630, height: 232, body: `
    <g ${event(0)}>${box(32, 28, 42, 42, theme.levels[0], 7)}${logo('repo', 41, 37, 24, theme.accent)}
      ${note(91, 57, name, theme.text, 25, 650)}${logo('arrow', 561, 38, 26, theme.accent)}</g>
    <g ${event(3)}>${wrap(item.description, 44).map((line, index) =>
      note(32, 105 + index * 25, line, theme.secondary, 21)).join('')}</g>
    <g ${event(6)}>${box(34, 144, 11, 11, languageColor[item.language] ?? theme.accent, 3)}
      ${note(56, 155, item.language, theme.text, 17, 600)}</g>${tags}` };
}

export function link(item, theme) {
  return { width: 296, height: 86, body: `
    <g ${event(1)}>${box(18, 20, 46, 46, theme.levels[0], 7)}
    ${logo(item.icon, 29, 31, 24, item.url ? theme.accent : theme.secondary)}
    ${note(78, item.url ? 51 : 40, item.name, theme.text, 21, 650)}
    ${item.url ? logo('arrow', 253, 32, 19, theme.accent) : note(78, 61, 'Chưa có liên kết', theme.secondary, 13)}</g>` };
}

export function portfolioButton({ label }, theme) {
  const ink = '#0D2A42';
  const [text = ''] = wrap(label, 22, 1);
  const fontSize = Math.min(39, Math.floor(700 / Math.max(1, length(text))));
  const tiles = [0, 1, 2, 3].map((index) => box(
    39 + (index % 2) * 21, 44 + Math.floor(index / 2) * 21, 16, 16, '#183F60', 3, event(index),
  )).join('');
  return { width: 630, height: 124, body: `
    <defs><linearGradient id="portfolio-fill">
      <stop stop-color="${theme.accent}"/><stop offset="1" stop-color="#71C3F5"/>
    </linearGradient></defs>
    ${box(5, 5, 620, 114, 'url(#portfolio-fill)', 16)}
    ${tiles}
    ${note(106, 62 + fontSize * 0.34, text, ink, fontSize, 750)}
    ${box(521, 31, 62, 62, ink, 12)}
    ${logo('arrow', 537, 47, 30, '#E6F8FF')}` };
}

export function footer(theme) {
  const cells = Array.from({ length: 36 }, (_, index) => box(32 + index * 33, 59, 25, 25,
    theme.levels[Math.min(4, 1 + Math.floor(index / 9))], 4, event(index))).join('');
  return { width: 1280, height: 139, body: title('$ git push origin main', theme) + cells
    + `<g ${event(39)}>${box(33, 104, 10, 10, theme.accent)}${note(55, 116, 'Đã đồng bộ', theme.secondary, 19, 600)}</g>` };
}
