import { readFile, writeFile } from 'node:fs/promises';

const login = 'eshaane';

export async function fetchHistory(request = fetch) {
  async function query(body, variables = {}) {
    const response = await request('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.GITHUB_TOKEN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: body, variables: { login, ...variables } }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error('GitHub HTTP ' + response.status);
    const { data, errors } = await response.json();
    if (errors?.length) throw new Error(errors[0].message);
    return data.user.contributionsCollection;
  }

  const { contributionYears } = await query(`
    query($login: String!) {
      user(login: $login) { contributionsCollection { contributionYears } }
    }`);
  const history = [];
  for (const year of contributionYears) {
    const result = await query(`
      query($login: String!, $from: DateTime!, $to: DateTime!) {
        user(login: $login) {
          contributionsCollection(from: $from, to: $to) {
            commitContributionsByRepository(maxRepositories: 100) {
              repository { nameWithOwner isPrivate primaryLanguage { name } }
              contributions { totalCount }
            }
          }
        }
      }`, { from: year + '-01-01T00:00:00Z', to: year + '-12-31T23:59:59Z' });
    history.push(...result.commitContributionsByRepository);
  }
  return history;
}

export function shares(data) {
  const counts = new Map();
  for (const { repository, contributions } of data) {
    // Don't count profile automation as language usage.
    if (repository.isPrivate || repository.nameWithOwner === login + '/' + login) continue;
    if (repository.primaryLanguage === null) continue;
    const { name } = repository.primaryLanguage;
    const count = contributions.totalCount;
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('Invalid count');
    if (count) counts.set(name, (counts.get(name) ?? 0) + count);
  }
  const top = [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).slice(0, 5);
  if (top.length < 5) throw new Error('Expected five public languages');
  const total = top.reduce((sum, [, count]) => sum + count, 0);
  // Allocate leftover tenths by largest remainder so the labels sum to 100%.
  const rows = top.map(([name, count]) => ({
    name, fraction: count / total, tenths: Math.floor(count * 1000 / total),
    remainder: (count * 1000) % total,
  }));
  const remaining = 1000 - rows.reduce((sum, row) => sum + row.tenths, 0);
  const ranked = [...rows].sort((a, b) => b.remainder - a.remainder);
  for (const row of ranked.slice(0, remaining)) row.tenths++;
  return rows.map(({ name, fraction, tenths }) => ({
    name, fraction, percent: (tenths / 10).toFixed(1) + '%',
  }));
}

// Preserve legible spacing when a longer language moves into a narrower slot.
function label(name, x, width) {
  const fit = name.length * 8 > width ? ` textLength="${width}" lengthAdjust="spacingAndGlyphs"` : '';
  return `<text x="${x}"${fit}>${name}</text>`;
}

function desktop(rows) {
  let x = 0;
  const bars = rows.map(({ fraction }, i) => {
    const width = fraction * 446;
    const bar = `    <rect class="c${i}" x="${x.toFixed(2)}" width="${width.toFixed(2)}" height="12" rx="3"/>`;
    x += width + 3;
    return bar;
  });
  const offsets = [0, 107, 198, 308, 396, 468];
  const labels = rows.map(({ name, percent }, i) => `    <g transform="translate(${offsets[i]})">
      <circle class="c${i}" cx="4" cy="-5" r="4"/>
      ${label(name, 14, offsets[i+1] - offsets[i] - 24)}
      <text class="share" y="29">${percent}</text>
    </g>`);
  return `  <rect class="card" x=".5" y=".5" width="509" height="167" rx="20"/>
  <text class="title" x="26" y="40">Languages</text>
  <text text-anchor="end" x="484" y="39">By commit</text>
  <g transform="translate(26 59)">
${bars.join('\n')}
  </g>
  <g transform="translate(26 106)">
${labels.join('\n')}
  </g>`;
}

function mobile(rows) {
  const bars = rows.map(({ name, fraction, percent }, i) => `  <g transform="translate(0 ${77 + 37*i})">
    ${label(name, 20, 90)}
    <use href="#track"/>
    <rect class="c${i}" x="119" y="-9" width="${(fraction * 131).toFixed(2)}" height="8" rx="4"/>
    <text class="share" text-anchor="end" x="320">${percent}</text>
  </g>`);
  return `  <rect class="card" x=".5" y=".5" width="339" height="251" rx="18"/>
  <text class="title" x="20" y="35">Languages</text>
  <text text-anchor="end" x="320" y="34">By commit</text>
  <defs>
    <rect id="track" x="119" y="-9" width="131" height="8" rx="4" fill="#93838b" opacity=".2"/>
  </defs>
${bars.join('\n')}`;
}

function card(rows, summary, small) {
  const [width, height] = small ? [340, 252] : [510, 168];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc">
  <title id="title">Languages by commit</title>
  <desc id="desc">Top five public languages: ${summary}.</desc>
  <style>
    text { font: 500 ${small ? 15 : 14}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; fill: #5a4c53 }
    .card { fill: #fcf8f9; stroke: #eadde0 }
    .title, .share { fill: #231e22; font-weight: 650; font-size: 20px; letter-spacing: -.5px }
    .share { font-variant-numeric: tabular-nums; font-size: ${small ? 16 : 22}px }
    .c0 { fill: #a01e35 } .c1 { fill: #ed6754 } .c2 { fill: #8066d1 }
    .c3 { fill: #308db0 } .c4 { fill: #d09a25 }
    @media (prefers-color-scheme: dark) {
      .card { fill: #171519; stroke: #362c32 }
      text { fill: #d4c9cf }
      .title, .share { fill: #fff8fa }
      .c0 { fill: #f6576d } .c1 { fill: #ff9979 } .c2 { fill: #b29bf7 }
      .c3 { fill: #70c6e4 } .c4 { fill: #f3ce6b }
    }
  </style>
${small ? mobile(rows) : desktop(rows)}
</svg>
`;
}

export function render(data, readme) {
  const rows = shares(data).map(row => ({
    ...row,
    name: row.name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;'),
  }));
  const summary = rows.map(row => row.name + ' ' + row.percent).join(', ');
  const alt = /alt="Languages by commit: [^"]*"/;
  if (!alt.test(readme)) throw new Error('Missing language card in README');
  return {
    'README.md': readme.replace(alt, () => `alt="Languages by commit: ${summary}"`),
    'languages.svg': card(rows, summary, false),
    'languages-mobile.svg': card(rows, summary, true),
  };
}

if (import.meta.main) {
  if (!process.env.GITHUB_TOKEN) throw new Error('Missing GITHUB_TOKEN');
  const files = render(await fetchHistory(), await readFile('README.md', 'utf8'));
  for (const [path, text] of Object.entries(files)) await writeFile(path, text);
}
