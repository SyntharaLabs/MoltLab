const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const counters = require(path.join(root, 'dashboard-counters.js'));

const moltlings = [
  { owner_wallet: 'mainnet:WalletA', agi_burned: 100 },
  { owner_wallet: 'mainnet:WalletA', agi_burned: 90 },
];
const runners = [{ wallet: 'WalletA', totalAgiBurned: 50 }];

test('authoritative chain burn total drives global display without double-counting app stores', () => {
  const stats = counters.aggregateAgiBurnStats(moltlings, runners, 'WalletA', 37_598_316.503115117);
  assert.equal(stats.trackedAppBurned, 150);
  assert.equal(stats.globalBurned, 37_598_316.503115117);
  assert.equal(stats.personalBurned, 150);
  assert.equal(stats.globalSource, 'x1-mainnet-supply');
});

test('tracked app total remains a safe fallback when chain total is unavailable', () => {
  const stats = counters.aggregateAgiBurnStats(moltlings, runners, 'WalletA');
  assert.equal(stats.globalBurned, 150);
  assert.equal(stats.globalSource, 'app-databases-fallback');
});

test('post-launch burned amount is derived exactly from the 500M baseline', () => {
  const api = require(path.join(root, 'api', 'global-agi-burned.js'));
  assert.equal(api.POST_LAUNCH_SUPPLY_RAW.toString(), '500000000000000000');
  assert.equal(api.burnedFromSupplyRaw('462401683496884883'), '37598316.503115117');
  assert.throws(() => api.burnedFromSupplyRaw('500000000000000001'));
});

test('page uses the requested label, chain endpoint, and five-minute refresh', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, />All post-launch AGI burned</);
  assert.match(html, /All post-launch AGI burned<\/span><span id="agiGlobal" style="font-size:\.82rem;font-weight:800/);
  assert.doesNotMatch(html, /id="agiGlobal"[^>]*>—<\/span><span[^>]*>AGI<\/span>/);
  assert.doesNotMatch(html, /id="agiGlobal2"[^>]*>—<\/span> AGI/);
  assert.doesNotMatch(html, /id="runnerAgiGlobal"[^>]*>—<\/span> AGI/);
  assert.match(html, /fetch\('\/api\/global-agi-burned'/);
  assert.match(html, /aggregateAgiBurnStats\(moltlingRows, runnerScores, walletAddress, _dashboardChainGlobalBurned\)/);
  assert.match(html, /intervalMs:\s*300_000/);
  assert.doesNotMatch(html, /intervalMs:\s*10_000/);
});

test('refresh controller defaults to five minutes and refreshes on focus/visibility', async () => {
  const listeners = {};
  let intervalMs = 0;
  let refreshes = 0;
  const documentObj = {
    hidden: false,
    addEventListener: (name, fn) => { listeners[name] = fn; },
    removeEventListener: () => {},
  };
  const windowObj = {
    addEventListener: (name, fn) => { listeners[name] = fn; },
    removeEventListener: () => {},
  };
  const controller = counters.createCounterRefreshController({
    refresh: async () => { refreshes += 1; },
    documentObj,
    windowObj,
    setIntervalFn: (_fn, ms) => { intervalMs = ms; return 1; },
    clearIntervalFn: () => {},
  });
  await controller.start();
  assert.equal(intervalMs, 300_000);
  assert.equal(refreshes, 1);
  await listeners.focus();
  assert.equal(refreshes, 2);
  documentObj.hidden = true;
  await listeners.visibilitychange();
  assert.equal(refreshes, 2);
  documentObj.hidden = false;
  await listeners.visibilitychange();
  assert.equal(refreshes, 3);
});
