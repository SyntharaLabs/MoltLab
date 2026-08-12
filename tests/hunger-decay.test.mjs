import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, '..', 'index.html'), 'utf8');

const expectedRates = {
  hacker: 0.0084,
  warrior: 0.0049,
  mage: 0.0056,
  wanderer: 0.0063,
};

function parseHungerRates(source) {
  const match = source.match(/const hungerRate = cls==='hacker'\?([0-9.]+) : cls==='warrior'\?([0-9.]+) : cls==='mage'\?([0-9.]+) : ([0-9.]+);/);
  assert.ok(match, 'deployed hunger-rate expression must remain identifiable');
  return {
    hacker: Number(match[1]),
    warrior: Number(match[2]),
    mage: Number(match[3]),
    wanderer: Number(match[4]),
  };
}

test('all Moltling classes decay hunger 65 percent slower', () => {
  assert.deepEqual(parseHungerRates(html), expectedRates);
});

test('65 percent slower rates produce the approved hungry timings', () => {
  const rates = parseHungerRates(html);
  const daysToHungry = Object.fromEntries(
    Object.entries(rates).map(([name, rate]) => [name, Number((75 / rate / 60 / 24).toFixed(2))]),
  );
  assert.deepEqual(daysToHungry, {
    hacker: 6.20,
    warrior: 10.63,
    mage: 9.30,
    wanderer: 8.27,
  });
});

test('visible care guidance matches the slower schedule', () => {
  assert.match(html, /Warriors ~11 days, Mages ~9 days, Wanderers ~8 days, Hackers ~6 days/);
  assert.match(html, /feed every ~11 days/);
  assert.match(html, /feed every ~9 days/);
  assert.match(html, /feed every ~6 days/);
  assert.match(html, /Feed every ~8 days/);
  assert.match(html, /check in every 6-11 days depending on class/);
  assert.doesNotMatch(html, /check in every 2-4 days depending on class/);
});
