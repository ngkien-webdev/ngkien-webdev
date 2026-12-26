const dayMilliseconds = 86_400_000;
const numberFormatter = new Intl.NumberFormat('en-US');
const monthFormatter = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
const blockAnimation = `
  .block { animation: block-in 12s var(--delay, 0s) both infinite; }
  @keyframes block-in {
    0% { opacity: 0; transform: translateY(-12px); }
    4%, 86% { opacity: 1; transform: translateY(0); }
    94%, 100% { opacity: 0; transform: translateY(0); }
  }
`;
const pixelAnimation = `
  .pixel { animation: pixel-in 12s var(--delay, 0s) both infinite; }
  @keyframes pixel-in {
    0% { opacity: 0; transform: scale(.72); }
    3%, 84% { opacity: 1; transform: scale(1); }
    92%, 100% { opacity: 0; transform: scale(1); }
  }
  .pixel { transform-box: fill-box; transform-origin: center; }
`;

function escapeText(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function label(x, y, value, size, color, attributes = '') {
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" ${attributes}>${escapeText(value)}</text>`;
}

function square(x, y, size, fill, attributes = '') {
  return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="2" fill="${fill}" ${attributes}/>`;
}

function animated(className, delay) {
  return `class="${className}" style="--delay:${delay.toFixed(3)}s"`;
}

function heading(title, width, theme, sample) {
  const titleText = label(32, 42, title, 24, theme.text, 'font-weight="600"');
  if (!sample) return titleText;
  return titleText
    + `<rect x="${width - 143}" y="20" width="111" height="28" rx="4" fill="${theme.levels[0]}" stroke="${theme.border}"/>`
    + label(width - 87.5, 38, 'Sample data', 12, theme.secondary, 'text-anchor="middle"');
}

export function stats(data, theme) {
  const width = 630;
  const height = 335;
  const entries = [
    ['Commits', data.totals.commits],
    ['PRs', data.totals.pullRequests],
    ['Issues', data.totals.issues],
    ['Stars', data.totals.stars],
    ['Repos', data.totals.repos],
  ];
  const scale = Math.log1p(Math.max(1, ...entries.map(([, value]) => value)));
  const body = [
    heading('GitHub stats', width, theme, data.sample),
    label(32, 69, 'Log scale', 13, theme.secondary),
    `<path d="M32 274H598" stroke="${theme.border}"/>`,
  ];

  entries.forEach(([name, value], index) => {
    const center = 85 + index * 115;
    const tiers = Math.ceil(8 * Math.log1p(value) / scale);
    for (let row = 0; row < tiers; row += 1) {
      for (let column = 0; column < 3; column += 1) {
        body.push(square(
          center - 28 + column * 20, 250 - row * 19, 16,
          theme.levels[Math.min(4, 1 + Math.floor(row / 2))],
          animated('block', index * 0.12 + row * 0.09 + column * 0.035),
        ));
      }
    }
    const count = numberFormatter.format(value);
    body.push(label(center, 260 - tiers * 19, count, Math.min(22, Math.floor(165 / count.length)), theme.text,
      `text-anchor="middle" font-weight="600" ${animated('block', index * 0.12 + tiers * 0.09 + 0.18)}`));
    body.push(label(center, 309, name, 15, theme.secondary, 'text-anchor="middle"'));
  });

  return { width, height, body: body.join(''), css: blockAnimation };
}

// Largest remainders allocate every cell and keep the displayed shares at 100%.
function languageShares(input) {
  const ordered = input.filter(({ bytes }) => bytes > 0)
    .sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name, 'en'));
  const total = ordered.reduce((sum, language) => sum + language.bytes, 0);
  if (!total) return [];

  const visible = ordered.slice(0, ordered.length > 7 ? 6 : 7);
  if (ordered.length > 7) {
    visible.push({ name: 'Other', bytes: ordered.slice(6).reduce((sum, language) => sum + language.bytes, 0) });
  }
  const shares = visible.map(({ name, bytes }) => {
    const percentage = 100 * bytes / total;
    return { name, cells: Math.floor(percentage), remainder: percentage % 1 };
  });
  const unallocated = 100 - shares.reduce((sum, share) => sum + share.cells, 0);
  shares.slice().sort((a, b) => b.remainder - a.remainder).slice(0, unallocated)
    .forEach((share) => { share.cells += 1; });
  return shares.filter((share) => share.cells > 0);
}

export function languages(data, theme) {
  const width = 630;
  const height = 335;
  const shares = languageShares(data.languages);
  const palette = theme.mode === 'dark'
    ? ['#53CCFF', '#5485F5', '#87E3F8', '#9AA9FD', '#239DBA', '#C6E5FC', '#B492F2']
    : ['#008CC6', '#315DCD', '#72C5E6', '#838FDE', '#14889A', '#ADD9F4', '#8659B4'];
  const body = [heading('Languages', width, theme, data.sample)];
  const grid = shares.flatMap((share, index) => Array(share.cells).fill(palette[index]));

  for (let index = 0; index < 100; index += 1) {
    const x = 32 + index % 10 * 22;
    const y = 75 + Math.floor(index / 10) * 22;
    body.push(square(x, y, 18, theme.levels[0]));
    if (grid[index]) body.push(square(x, y, 18, grid[index], animated('pixel', index * 0.012)));
  }

  body.push(label(32, 312, '1 square = 1%', 12, theme.secondary));
  if (shares.length === 0) {
    body.push(label(292, 120, 'No language data', 16, theme.secondary));
  }
  shares.forEach(({ name, cells }, index) => {
    const y = 81 + index * 30;
    const attributes = animated('pixel', 0.24 + 0.1 * index);
    const characters = [...name];
    const displayName = characters.length > 25 ? `${characters.slice(0, 24).join('')}…` : name;
    body.push(`<g ${attributes}><title>${escapeText(name)}</title>`
      + square(292, y, 13, palette[index])
      + label(316, y + 12, displayName, 15, theme.text)
      + label(598, y + 12, `${cells}%`, 15, theme.secondary, 'text-anchor="end"')
      + '</g>');
  });

  return { width, height, body: body.join(''), css: pixelAnimation };
}

function monthLabel(date) {
  return monthFormatter.format(new Date(date));
}

function streaksFor(days) {
  let run = [];
  let longest = [];
  let lastActive = [];
  for (const day of days) {
    if (day.count <= 0) {
      run = [];
      continue;
    }
    if (day.timestamp - run.at(-1)?.timestamp !== dayMilliseconds) run = [];
    run.push(day);
    lastActive = run;
    if (run.length > longest.length) longest = run;
  }
  const elapsed = days.at(-1)?.timestamp - lastActive.at(-1)?.timestamp;
  const current = elapsed === 0 || elapsed === dayMilliseconds ? lastActive : [];
  return { current, longest };
}

function dateRange(days) {
  if (days.length === 0) return '—';
  if (days.length === 1) return days[0].date;
  return `${days[0].date} → ${days.at(-1).date}`;
}

export function streak(data, theme) {
  const width = 1280;
  const height = 287;
  const days = data.calendar.map((day) => ({ ...day, timestamp: Date.parse(day.date) }))
    .filter(({ timestamp }) => Number.isFinite(timestamp))
    .sort((a, b) => a.timestamp - b.timestamp);
  const { longest, current } = streaksFor(days);
  const start = days[0]?.timestamp;
  const sunday = start - new Date(start).getUTCDay() * dayMilliseconds;
  const highlights = new Map(longest.map(({ date }, index) => [date, index]));
  const highlightSpacing = Math.min(0.07, 1.35 / Math.max(longest.length, 1));
  const body = [
    heading('Contribution streak', width, theme, data.sample),
    `<path d="M929 73V251" stroke="${theme.border}"/>`,
  ];

  if (days.length === 0) body.push(label(32, 132, 'No contribution days available', 17, theme.secondary));
  let previousMonth;
  let monthColumn = -4;
  days.forEach((day) => {
    const offset = (day.timestamp - sunday) / dayMilliseconds;
    const column = Math.floor(offset / 7);
    const x = 32 + column * 16;
    const y = 98 + (offset % 7) * 16;
    const month = day.date.slice(0, 7);
    if (month !== previousMonth && column - monthColumn >= 3) {
      body.push(label(x, 85, monthLabel(day.date), 12, theme.secondary));
      previousMonth = month;
      monthColumn = column;
    }
    const title = `${day.date} · ${day.count} ${day.count === 1 ? 'contribution' : 'contributions'}`;
    const level = theme.levels[day.level] ?? theme.levels[0];
    body.push(`<g><title>${escapeText(title)}</title>`
      + square(x, y, 13, theme.levels[0])
      + square(x, y, 13, level, animated('pixel', column * 0.014 + (offset % 7) * 0.015))
      + '</g>');
    if (highlights.has(day.date)) {
      body.push(square(x, y, 13, theme.accent,
        `fill-opacity=".35" stroke="${theme.accent}" stroke-width="1.5" ${animated('pixel', 1.05 + highlights.get(day.date) * highlightSpacing)}`));
    }
  });

  body.push(label(32, 238, 'Less', 12, theme.secondary));
  theme.levels.forEach((color, index) => body.push(square(69 + index * 16, 227, 13, color)));
  body.push(label(156, 238, 'More', 12, theme.secondary));
  body.push(square(224, 227, 13, theme.levels[2], `stroke="${theme.accent}" stroke-width="1.5"`));
  body.push(label(245, 238, 'Longest streak', 12, theme.secondary));

  const totals = [
    ['Total contributions', numberFormatter.format(data.totals.contributions), days],
    ['Current streak', `${current.length} ${current.length === 1 ? 'day' : 'days'}`, current],
    ['Longest streak', `${longest.length} ${longest.length === 1 ? 'day' : 'days'}`, longest],
  ];
  totals.forEach(([title, value, range], index) => {
    const y = 93 + index * 63;
    body.push(label(956, y, title, 14, theme.secondary));
    body.push(label(1248, y, value, 20, theme.text, `text-anchor="end" font-weight="600" ${animated('pixel', 0.26 + index * 0.16)}`));
    body.push(label(956, y + 23, dateRange(range), 12, theme.secondary));
  });

  return { width, height, body: body.join(''), css: pixelAnimation };
}

// Fictional fixture with a fixed date range, so successive offline renders match.
const sampleEnd = Date.UTC(2026, 11, 26);
let sampleSeed = 301;
const sampleCalendar = Array.from({ length: 365 }, (_, index) => {
  sampleSeed = (Math.imul(sampleSeed, 1_664_525) + 1_013_904_223) >>> 0;
  const draw = sampleSeed / 2 ** 32;
  const isStreak = (index >= 109 && index <= 132) || index >= 357;
  const count = isStreak ? Math.ceil(draw * 8) : draw > 0.53 ? Math.ceil((draw - 0.53) * 15) : 0;
  const level = count === 0 ? 0 : Math.min(4, Math.ceil(count / 2));
  const date = new Date(sampleEnd - (364 - index) * dayMilliseconds).toISOString().slice(0, 10);
  return { date, count, level };
});
const sampleTotal = sampleCalendar.reduce((sum, day) => sum + day.count, 0);

export const sampleData = {
  sample: true,
  totals: {
    commits: sampleTotal - 79,
    pullRequests: 64,
    issues: 15,
    stars: 138,
    repos: 12,
    followers: 26,
    contributions: sampleTotal,
  },
  calendar: sampleCalendar,
  languages: [
    { name: 'TypeScript', bytes: 475_000 },
    { name: 'JavaScript', bytes: 235_000 },
    { name: 'CSS', bytes: 115_000 },
    { name: 'HTML', bytes: 85_000 },
    { name: 'Python', bytes: 60_000 },
    { name: 'Shell', bytes: 30_000 },
  ],
};
