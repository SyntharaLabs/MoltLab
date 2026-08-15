import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { PRODUCTION_CONFIG, requirePinnedVerifierApiBase } from '../novagrid/browser-production.mjs';

const root = new URL('../', import.meta.url);
const source = await readFile(new URL('index.html', root), 'utf8');
const readOptional = path => readFile(new URL(path, root), 'utf8').catch(() => '');
const bridgeSource = await readOptional('novagrid-bridge.js');
const childIndex = await readOptional('novagrid/index.html');
const productionEntry = await readOptional('novagrid/production-entry.mjs');
const require = createRequire(import.meta.url);

function between(text, start, end) {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  assert.ok(from >= 0, `missing ${start}`);
  assert.ok(to > from, `missing ${end} after ${start}`);
  return text.slice(from, to);
}

test('NovaGrid is visibly and internally ordered between Village and Runner', () => {
  const village = source.indexOf('id="tab-world"');
  const nova = source.indexOf('id="tab-novagrid"');
  const originalRunner = source.indexOf('id="tab-originalrunner"');
  const reloaded = source.indexOf('id="tab-runner"');
  assert.ok(village >= 0 && nova > village && originalRunner > nova && reloaded > originalRunner);
  assert.match(source.slice(nova, originalRunner), />[^<]*NOVA GRID<\/button>/);
  assert.match(source, /'world','novagrid','originalrunner','runner'/);
});

test('phones navigate top-level to canonical NovaGrid before iframe or tab mutation', () => {
  assert.match(source, /const NOVAGRID_STANDALONE_URL = 'https:\/\/novagridx1\.vercel\.app\/';/);
  const classifier = between(source, 'function isNovaGridPhone(){', 'function showNovaGridLoadError');
  assert.match(classifier, /Windows\|Win32\|Win64/);
  assert.match(classifier, /if\(isWindows\) return false;/);
  assert.match(classifier, /iPhone\|iPad\|iPod|iPhone.*iPad.*iPod/);
  assert.match(classifier, /Android/);
  assert.match(classifier, /userAgentData\?\.mobile === true/);
  const showTabPrefix = between(source, 'function showTab(n, skipHistory){', "  sfx('tab');");
  assert.match(showTabPrefix, /if\(n==='novagrid' && isNovaGridPhone\(\)\)[\s\S]*window\.location\.assign\(NOVAGRID_STANDALONE_URL\)[\s\S]*return;/);
});

test('Windows touch and MSI Claw remain on the desktop NovaGrid embed path', () => {
  const classifier = between(source, 'function isNovaGridPhone(){', 'function showNovaGridLoadError');
  const classify = ({ userAgent, platform, touchPoints = 0, mobile = false }) =>
    Function('navigator', `${classifier}; return isNovaGridPhone();`)({ userAgent, platform, maxTouchPoints: touchPoints, userAgentData: { mobile } });
  assert.equal(classify({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32', touchPoints: 10, mobile: true }), false);
  assert.equal(classify({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS)', platform: 'iPhone', touchPoints: 5, mobile: true }), true);
  assert.equal(classify({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)', platform: 'Linux armv8l', touchPoints: 5, mobile: true }), true);
  assert.equal(classify({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', touchPoints: 0, mobile: false }), false);
});

test('desktop lazily embeds packaged NovaGrid once with bounded loading and recovery UI', () => {
  const section = between(source, '<!-- NOVAGRID -->', '<!-- ORIGINAL RUNNER -->');
  assert.match(section, /id="novagridFrame"[\s\S]*src="about:blank"[\s\S]*title="Nova Grid"/);
  assert.match(section, /allow="fullscreen; screen-wake-lock"/);
  assert.match(section, /id="novagridLoading"/);
  assert.match(section, /id="novagridError"/);
  assert.match(section, /onclick="retryNovaGrid\(\)"/);
  assert.match(section, /href="https:\/\/novagridx1\.vercel\.app\/"[\s\S]*target="_blank"[\s\S]*rel="noopener noreferrer"/);
  const loader = between(source, 'function loadNovaGrid(){', 'function retryNovaGrid(){');
  assert.match(loader, /frame\.getAttribute\('src'\) !== 'about:blank'/);
  assert.match(loader, /frame\.src = '\/novagrid\/\?embedded=moltlab'/);
  const block = between(source, "if(n==='novagrid'){", "if(n==='originalrunner'){");
  assert.match(block, /frame\.getAttribute\('src'\) === 'about:blank'/);
  assert.match(block, /loadNovaGrid\(\)/);
  assert.doesNotMatch(block, /window\.open|connectWallet|\.connect\s*\(|\.request\s*\(|signTransaction|signMessage|submit|broadcast/i);
});

test('NovaGrid bridge is path-scoped, inert on install, and preserves provider-specific signing contracts', async () => {
  assert.match(source, /novagrid-bridge\.js\?v=novagrid-bridge-v2/);
  assert.match(bridgeSource, /\/novagrid\//);
  assert.doesNotMatch(bridgeSource, /\.click\s*\(/);
  const bridge = require('../novagrid-bridge.js');
  const account = { toString: () => 'NovaGridBridge11111111111111111111111111111' };
  const calls = [];
  const native = {
    publicKey: account,
    connect() { calls.push(['connect']); },
    request() { calls.push(['request']); },
    async signTransaction(payload) { calls.push(['signTransaction', this, payload]); return payload; },
    async signMessage(payload) {
      calls.push(['signMessage', this, payload]);
      return { signature: Uint8Array.from({ length: 64 }, (_, index) => index) };
    },
    on() {}, off() {},
  };

  const backpackChild = { location: { origin: 'https://moltlab.vercel.app', pathname: '/novagrid/' } };
  assert.equal(bridge.installNovaGridBridge({ frame: { contentWindow: backpackChild }, hostOrigin: 'https://moltlab.vercel.app', provider: native, account, kind: 'backpack', connected: true, isCurrent: () => true }), true);
  assert.equal(calls.length, 0, 'bridge installation must not call the wallet');
  const transaction = { realm: 'novagrid-child' };
  assert.equal(await backpackChild.backpack.signTransaction(transaction), transaction);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1], native);
  assert.equal(calls[0][2], transaction, 'Backpack receives the exact original child transaction object');

  calls.length = 0;
  const x1Child = { location: { origin: 'https://moltlab.vercel.app', pathname: '/novagrid/' } };
  assert.equal(bridge.installNovaGridBridge({ frame: { contentWindow: x1Child }, hostOrigin: 'https://moltlab.vercel.app', provider: native, account, kind: 'x1Wallet', connected: true, isCurrent: () => true }), true);
  const foreign = runInNewContext('Uint8Array.from([9,1,2,3,8]).subarray(1,4)');
  await x1Child.x1Wallet.signTransaction(foreign);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1], native);
  assert.ok(calls[0][2] instanceof Uint8Array);
  assert.deepEqual(Array.from(calls[0][2]), [1,2,3]);
  assert.notEqual(calls[0][2], foreign);

  const signedMessage = await x1Child.x1Wallet.signMessage(foreign);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][1], native);
  assert.ok(calls[1][2] instanceof Uint8Array);
  assert.deepEqual(Array.from(calls[1][2]), [1,2,3]);
  assert.deepEqual(signedMessage, {
    signature: Buffer.from(Uint8Array.from({ length: 64 }, (_, index) => index)).toString('base64'),
  });
});

test('NovaGrid bridge revokes only its own provider and blocks stale wallet use', () => {
  const bridge = require('../novagrid-bridge.js');
  const account = { toString: () => 'NovaGridBridge11111111111111111111111111111' };
  const native = { publicKey: account, signTransaction: tx => tx };
  let current = true;
  const child = { location: { origin: 'https://moltlab.vercel.app', pathname: '/novagrid/' } };
  const frame = { contentWindow: child };
  assert.equal(bridge.installNovaGridBridge({ frame, hostOrigin: 'https://moltlab.vercel.app', provider: native, account, kind: 'backpack', connected: true, isCurrent: () => current }), true);
  current = false;
  assert.throws(() => child.backpack.signTransaction({}), /wallet changed/i);
  const walletOwned = { walletOwned: true };
  child.backpack = walletOwned;
  bridge.revokeNovaGridBridge(frame);
  assert.equal(child.backpack, walletOwned);
});

test('mobile CSS prevents a NovaGrid iframe flash before top-level routing', () => {
  assert.match(source, /\.is-mobile #sec-novagrid \{ display: none !important; \}/);
});

test('packaged child preserves current NovaGrid v20 identity and remains inert on load', () => {
  assert.match(childIndex, /direct-claim-run-v20/);
  assert.match(childIndex, /production-entry\.mjs\?v=direct-claim-run-v20-embedfix1/);
  assert.doesNotMatch(childIndex, /autoconnect|auto-connect|\.click\(\)/i);
});

test('packaged NovaGrid pins MoltLab to the exact canonical verifier endpoint', () => {
  const config = {
    productionOrigin: 'https://moltlab.vercel.app',
    verifierOrigin: 'https://novagridx1.vercel.app',
  };
  const root = { location: { origin: config.productionOrigin } };
  assert.equal(
    requirePinnedVerifierApiBase(root, 'https://novagridx1.vercel.app/api/novagrid/v1', config),
    'https://novagridx1.vercel.app/api/novagrid/v1',
  );
  for (const value of [
    'http://novagridx1.vercel.app/api/novagrid/v1',
    'https://evil.example/api/novagrid/v1',
    'https://novagridx1.vercel.app/api/novagrid/v1/extra',
    'https://novagridx1.vercel.app/api/novagrid/v1?redirect=1',
  ]) assert.throws(() => requirePinnedVerifierApiBase(root, value, config), /pinned|origin/i);
  assert.throws(
    () => requirePinnedVerifierApiBase({ location: { origin: 'https://preview.example' } }, 'https://novagridx1.vercel.app/api/novagrid/v1', config),
    /host origin/i,
  );
});

test('embedded production bootstrap publishes its exact runtime capability before any async work', () => {
  const bootstrap = between(productionEntry, 'export async function bootstrapProduction', '\n}\n\nbootstrapProduction');
  const capabilityGate = bootstrap.indexOf('runtimeCapabilityEnabled(root,config)');
  const publish = bootstrap.indexOf('root.__NOVA_GRID_RUNTIME__=config');
  const firstAwait = bootstrap.indexOf('await ');
  assert.ok(capabilityGate >= 0, 'production capability gate missing');
  assert.ok(publish > capabilityGate, 'runtime capability must be published only after the exact-origin gate');
  assert.ok(firstAwait < 0 || publish < firstAwait, 'the UI runtime gate must be configured before wallet interaction can race bootstrap');

  const expectationSource = between(childIndex, 'function rewardRuntimeExpectedHere', 'function clearSettlementAutoRecovery');
  const expected = Function(`${expectationSource}; return rewardRuntimeExpectedHere;`)();
  assert.equal(expected({ origin: 'https://moltlab.vercel.app', configuredOrigin: PRODUCTION_CONFIG.productionOrigin }), true);
  assert.equal(expected({ origin: 'https://preview.example', configuredOrigin: PRODUCTION_CONFIG.productionOrigin }), false);
});

test('embedded NovaGrid keeps canonical presentation without a MoltLab-only child banner', () => {
  assert.doesNotMatch(childIndex, /moltlab-banner|moltlab-nova-grid-banner\.jpg/);
});
