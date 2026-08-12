const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('global X1X endpoint reads cumulative program minted and cross-checks supply', () => {
  const api = require(path.join(root, 'api', 'global-x1x-minted.js'));
  assert.equal(api.X1X_MINT, '7z2PRr3SXJsVpvpqSnvMphjbwpWgigFXpXoozqjc3N46');
  assert.equal(api.MOLTRUNNER_STATE, '5Har2Phjkr4geSchiQLcMMw7Y913srUwnfN8Ks3v41Sv');

  const account = Buffer.alloc(161);
  account.writeBigUInt64LE(17_640_641_000_000_000n, api.TOTAL_MINTED_OFFSET);
  assert.equal(api.programMintedRawFromBase64(account.toString('base64')), 17_640_641_000_000_000n);
  assert.deepEqual(
    api.resolveX1xMintedRaw(17_640_641_000_000_000n, 17_640_641_000_000_000n),
    { mintedRaw: 17_640_641_000_000_000n, consistent: true },
  );
  assert.deepEqual(
    api.resolveX1xMintedRaw(17_640_641_000_000_000n, null),
    { mintedRaw: 17_640_641_000_000_000n, consistent: null },
  );
  assert.throws(() => api.resolveX1xMintedRaw(null, 17_640_641_000_000_000n));
});

test('MoltLab games X1X minted is adjacent to post-launch AGI burned and does not start at zero', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const agi = html.indexOf('id="agiBurnChip"');
  const x1x = html.indexOf('id="x1xMintChip"');
  assert.ok(agi >= 0 && x1x > agi);
  assert.ok(x1x - agi < 2200, 'X1X counter should be immediately adjacent to AGI counter');
  assert.match(html, />X1X minted through MoltLab games</);
  assert.match(html, /id="x1xGlobal"[^>]*>—<\/span>/);
  assert.doesNotMatch(html, /id="x1xGlobal"[^>]*>0<\/span>/);
});

test('existing dashboard refresh includes X1X and retains its last known value', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /fetch\('\/api\/global-x1x-minted'/);
  assert.match(html, /let _dashboardX1xMinted = null/);
  assert.match(html, /if \(x1xResult\.status === 'fulfilled'\) _dashboardX1xMinted = x1xResult\.value/);
  assert.match(html, /animateAgi\(document\.getElementById\('x1xGlobal'\), Math\.floor\(_dashboardX1xMinted\)\)/);
  assert.match(html, /intervalMs:\s*300_000/);
  assert.doesNotMatch(html, /setInterval\([^)]*global-x1x/i);
});
