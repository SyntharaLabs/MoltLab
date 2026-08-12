const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const counters = require(path.join(root, 'dashboard-counters.js'));

test('paired game counter preserves the fractional AGI needed for the exact 1:10 display', () => {
  assert.equal(counters.formatCounterValue(3_525_060.9), '3,525,060.9');
  assert.equal(counters.formatCounterValue(35_250_609), '35,250,609');
});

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

test('MoltLab game burn amount is read from the shared reward-program state', () => {
  const api = require(path.join(root, 'api', 'global-agi-burned.js'));
  assert.equal(api.MOLTLAB_REWARD_STATE, '5Har2Phjkr4geSchiQLcMMw7Y913srUwnfN8Ks3v41Sv');
  const account = Buffer.alloc(161);
  account.writeBigUInt64LE(3_525_060_900_000_000n, api.TOTAL_AGI_BURNED_OFFSET);
  assert.equal(api.programBurnedRawFromBase64(account.toString('base64')).toString(), '3525060900000000');
});

test('page labels the paired MoltLab game burn counter and refreshes every five minutes', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, />AGI burned through MoltLab games</);
  assert.match(html, /AGI burned through MoltLab games<\/span><span id="agiGlobal" style="font-size:\.82rem;font-weight:800/);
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
