import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import subsetFont from 'subset-font';
import { header } from './header.mjs';
import { stats, languages, streak, sampleData } from './metrics.mjs';
import { about, stack, projectsHeading, project, link, portfolioButton, footer, escapeXml } from './panels.mjs';

const themes = {
  light: {
    mode: 'light', card: '#13253B', cardGlow: '#1C3550', border: '#355773', text: '#F0F8FF', secondary: '#B6CDE2',
    levels: ['#1C344E', '#285678', '#367DA9', '#4EA6D8', '#9CDDFF'], accent: '#9CDDFF',
    portrait: ['#ABDFFF', '#7EC8F3', '#51AFE5', '#368FC5', '#2474AA', '#1B5B8B', '#174877'],
    scenePortrait: ['#112740', '#194870', '#206B9C', '#3290C2', '#58B5E1', '#91D3F4', '#D0EEFF'],
  },
  dark: {
    mode: 'dark', card: '#0C192A', cardGlow: '#142840', border: '#294660', text: '#EAF5FF', secondary: '#A7C1D9',
    levels: ['#172B43', '#214768', '#2C719F', '#459ED2', '#90D8FF'], accent: '#90D8FF',
    portrait: ['#B5E8FF', '#80CFFF', '#53B5F4', '#3095D8', '#2175B5', '#1A5B92', '#174775'],
    scenePortrait: ['#102A44', '#19446C', '#206294', '#2A84BC', '#4CA9DC', '#80CCF2', '#C0EAFF'],
  },
};

const profile = new URL('./', import.meta.url);
const cards = new URL('cards/', profile);
const require = createRequire(import.meta.url);
const fontRoot = dirname(require.resolve('@fontsource-variable/jetbrains-mono/package.json'));
const fontIndex = await readFile(join(fontRoot, 'index.css'), 'utf8');
const fontFaces = await Promise.all([...fontIndex.matchAll(
  /src: url\(\.\/([^)]*)\)[^;]*;\s*unicode-range: ([^;]*);/gu,
)].map(async ([, file, unicodeRange]) => ({
  buffer: await readFile(join(fontRoot, file)),
  ranges: unicodeRange.split(',').map((range) => {
    const [start, end = start] = range.trim().slice(2).split('-');
    return [parseInt(start, 16), parseInt(end, 16)];
  }),
})));
const cachedFonts = new Map();

function decodeXml(text) {
  return text.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/giu, (_, entity) => {
    if (entity.startsWith('#x')) return String.fromCodePoint(parseInt(entity.slice(2), 16));
    if (entity.startsWith('#')) return String.fromCodePoint(Number(entity.slice(1)));
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[entity] ?? _;
  });
}

function fontFor(svgBody) {
  const text = [...svgBody.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gu)]
    .map((match) => decodeXml(match[1].replace(/<[^>]*>/gu, ''))).join('');
  const characters = [...new Set(text)].sort().join('');
  if (!characters) return '';
  if (!cachedFonts.has(characters)) cachedFonts.set(characters, subsetFaces(characters));
  return cachedFonts.get(characters);
}

async function subsetFaces(characters) {
  const rules = await Promise.all(fontFaces.map(async ({ buffer, ranges }) => {
    const used = [...characters].filter((character) => {
      const codePoint = character.codePointAt(0);
      return ranges.some(([start, end]) => codePoint >= start && codePoint <= end);
    });
    if (!used.some((character) => character.trim())) return '';
    const reduced = await subsetFont(buffer, used.join(''), { targetFormat: 'woff2' });
    const rangesUsed = used.map((character) => `U+${character.codePointAt(0).toString(16)}`).join(',');
    return `@font-face{font-family:ProfileMono;font-weight:100 800;src:url(data:font/woff2;base64,${reduced.toString('base64')}) format('woff2');unicode-range:${rangesUsed}}`;
  }));
  return rules.join('\n');
}

async function renderSvg(art, theme, alt) {
  const { width, height, body, css = '' } = art;
  const font = await fontFor(body);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="card-title">
<title id="card-title">${escapeXml(alt)}</title>
<style><![CDATA[
${font}
text{font-family:ProfileMono,'JetBrains Mono',monospace}
.pop{animation:pop 12s var(--delay,0s) both infinite}
@keyframes pop{0%{opacity:0;transform:translateY(5px)}8%,86%{opacity:1;transform:translateY(0)}94%,100%{opacity:0;transform:translateY(4px)}}
${css}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
]]></style>
<defs>
  <radialGradient id="card-surface" cx="68%" cy="0%" r="96%">
    <stop stop-color="${theme.cardGlow}"/>
    <stop offset="1" stop-color="${theme.card}"/>
  </radialGradient>
</defs>
<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="20" fill="url(#card-surface)" stroke="${theme.border}" stroke-width="2"/>
${body}
</svg>\n`.replace(/[ \t]+$/gmu, '');
}

async function getData(username) {
  try {
    const data = JSON.parse(await readFile(new URL('data/github.json', profile), 'utf8'));
    if ((!username || data.username?.toLowerCase() === username.toLowerCase())
        && data.totals && Array.isArray(data.calendar) && Array.isArray(data.languages)) return data;
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(`Ignoring unreadable GitHub cache: ${error.message}`);
  }
  return sampleData;
}

function safeUrl(value) {
  if (!value) return null;
  const url = new URL(value);
  if (url.protocol !== 'https:' && url.protocol !== 'mailto:') throw new Error(`Unsupported link protocol: ${url.protocol}`);
  return escapeXml(url.href);
}

function picture({ id, alt, width, url }) {
  const tag = `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${id}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${id}-light.svg"><img alt="${escapeXml(alt)}" width="${width}%" src="profile/cards/${id}-light.svg"></picture>`;
  const href = safeUrl(url);
  return href ? `<a href="${href}">${tag}</a>` : tag;
}

const config = JSON.parse(await readFile(new URL('config.json', profile), 'utf8'));
const data = await getData(config.username);
config.username ||= data.username;
const sample = data.sample ? ' (dữ liệu mẫu)' : '';
const card = (id, alt, draw, width = 100, url = null) => ({ id, alt, draw, width, url });
const rows = [
  [card('header', [config.name, config.role, config.location, config.photo?.alt].filter(Boolean).join(' | '), (theme) => header(config, theme, theme.mode))],
  ...(config.portfolio?.url ? [[card('portfolio', config.portfolio.label, (theme) => portfolioButton(config.portfolio, theme), 49, config.portfolio.url)]] : []),
  [card('about', 'Giới thiệu | git log: ' + config.about.map(({ message, date }) => `${message} (${date})`).join(' | '), (theme) => about(config.about, theme))],
  [card('stack', 'Công nghệ | ' + config.stack.map(({ name }) => name).join(', '), (theme) => stack(config.stack, theme))],
  [
    card('stats', 'Thống kê GitHub về commit, PR, issue, sao và kho mã' + sample, (theme) => stats(data, theme), 49),
    card('languages', 'Tỷ lệ ngôn ngữ theo dung lượng mã nguồn' + sample, (theme) => languages(data, theme), 49),
  ],
  [card('streak', 'Lịch đóng góp GitHub, chuỗi hiện tại và chuỗi dài nhất' + sample, (theme) => streak(data, theme))],
  [card('projects', 'Dự án nổi bật', projectsHeading)],
];

for (let index = 0; index < config.projects.length; index += 2) {
  rows.push(config.projects.slice(index, index + 2).map((item, offset) =>
    card(`project-${index + offset + 1}`, `${item.name} | ${item.description} ${item.language}. ${item.tags.join(', ')}.`, (theme) => project(item, theme), 49, item.url)));
}

const activeLinks = config.links.map((item) => ({
  ...item,
  url: item.url ?? (item.icon === 'github' && config.username ? `https://github.com/${config.username}` : null),
})).filter(({ url }) => url);
for (let index = 0; index < activeLinks.length; index += 4) {
  rows.push(activeLinks.slice(index, index + 4).map((item, offset) =>
    card(`link-${index + offset + 1}`, item.name, (theme) => link(item, theme), 23, item.url)));
}
rows.push([card('footer', 'git push origin main | Đã đồng bộ', footer)]);

await mkdir(cards, { recursive: true });
const written = new Set();
for (const spec of rows.flat()) {
  await Promise.all(Object.values(themes).map(async (theme) => {
    const art = await spec.draw(theme);
    const svg = await renderSvg(art, theme, spec.alt);
    const name = `${spec.id}-${theme.mode}.svg`;
    await writeFile(new URL(name, cards), svg);
    written.add(name);
  }));
}
for (const file of await readdir(cards)) {
  if (/^(?:(?:project|link)-\d+|portfolio)-(?:light|dark)\.svg$/u.test(file) && !written.has(file)) {
    await unlink(new URL(file, cards));
  }
}

const readme = rows.map((row) => `<p align="center">\n${row.map(picture).join('\n')}\n</p>`).join('\n\n');
await writeFile(new URL('../README.md', profile), `<!-- Generated from profile/config.json -->\n\n${readme}\n`);
console.log(`Rendered ${rows.flat().length * 2} SVGs and README.md${sample}.`);
