import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { shares, render, fetchHistory } from './languages.mjs';

const repository = (name, totalCount, overrides = {}) => ({
  repository: { primaryLanguage: name ? { name } : null, isPrivate: false, nameWithOwner: 'example/code', ...overrides },
  contributions: { totalCount },
});

test('combines years and ranks the top five without private or profile activity', () => {
  const data = [
    repository('Python', 4), repository('Swift', 2), repository('Java', 3),
    repository('Go', 5), repository('Ruby', 1), repository('C', 4),
    repository('Python', 2), repository(null, 10),
    repository('Private', 20, { isPrivate: true }),
    repository('JavaScript', 50, { nameWithOwner: 'eshaane/eshaane' }),
  ];
  assert.deepEqual(shares(data).map(row => [row.name, row.percent]), [
    ['Python', '30.0%'], ['Go', '25.0%'], ['C', '20.0%'], ['Java', '15.0%'], ['Swift', '10.0%'],
  ]);
});

test('rounding does not lose a tenth or change the total', () => {
  const data = ['A','B','C','D','E'].map((name, i) => repository(name, i ? 1 : 2));
  const rows = shares(data);
  assert.deepEqual(rows.map(row => row.percent), ['33.3%', '16.7%', '16.7%', '16.7%', '16.6%']);
});

test('a new lead language changes both bars and the accessible summary', async () => {
  const readme = await readFile('README.md', 'utf8');
  const data = ['Rust','Python','Java','Go','C'].map((name, i) => repository(name, i ? 1 : 4));
  const files = render(data, readme);
  for (const text of Object.values(files)) assert.match(text, /Rust 50\.0%/);
  assert.match(files['languages.svg'], /width="223\.00"/);
  assert.match(files['languages-mobile.svg'], /width="65\.50"/);
  assert.equal(files['README.md'].split('alt="Languages by commit:')[0], readme.split('alt="Languages by commit:')[0]);
});

test('empty or malformed results cannot replace the cards', () => {
  assert.throws(() => shares([]), /five public languages/);
  assert.throws(() => shares([repository('Java', -1)]), /Invalid count/);
});

test('an API error in one year rejects the entire refresh', async () => {
  const responses = [
    {data: {user: {contributionsCollection: {contributionYears: [2024, 2025]}}}},
    {data: {user: {contributionsCollection: {commitContributionsByRepository: [repository('Rust', 10)]}}}},
    {errors: [{message: 'rate limited'}], data: {user: null}},
  ];
  await assert.rejects(fetchHistory(async () => Response.json(responses.shift())), /rate limited/);
});
