import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const source = await readFile(new URL('index.html', root), 'utf8');
const readOptional = async path => readFile(new URL(path, root), 'utf8').catch(() => '');
const bridgeSource = await readOptional('original-runner-bridge.js');
const runnerIndexSource = await readOptional('original-runner/index.html');
const runnerGameSource = await readOptional('original-runner/game.js');
const runnerStylesSource = await readOptional('original-runner/styles.css');
const vercel = JSON.parse(await readFile(new URL('vercel.json', root), 'utf8'));
const require = createRequire(import.meta.url);

function between(text, start, end) {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  assert.ok(from >= 0, `missing ${start}`);
  assert.ok(to > from, `missing ${end} after ${start}`);
  return text.slice(from, to);
}

test('Runner is visibly and internally ordered between Village and Reloaded', () => {
  const village = source.indexOf('id="tab-world"');
  const original = source.indexOf('id="tab-originalrunner"');
  const reloaded = source.indexOf('id="tab-runner"');
  assert.ok(village >= 0 && original > village && reloaded > original);
  assert.match(source.slice(original, reloaded), />RUNNER<\/button>/);
  assert.match(source.slice(reloaded, source.indexOf('</button>', reloaded) + 9), /> RELOADED<\/button>/);
  assert.match(source, /'world','novagrid','originalrunner','runner'/);
});

test('phones navigate top-level to canonical MoltRunner before creating an iframe', () => {
  assert.match(source, /const ORIGINAL_RUNNER_STANDALONE_URL = 'https:\/\/moltrunner\.vercel\.app\/';/);
  const classifier = between(source, 'function isOriginalRunnerPhone(){', 'function showOriginalRunnerLoadError');
  assert.match(classifier, /Windows\|Win32\|Win64/);
  assert.match(classifier, /if\(isWindows\) return false;/);
  assert.match(classifier, /userAgentData\?\.mobile === true/);
  const showTabPrefix = between(source, 'function showTab(n, skipHistory){', "  sfx('tab');");
  assert.match(showTabPrefix, /if\(n==='originalrunner' && isOriginalRunnerPhone\(\)\)[\s\S]*window\.location\.assign\(ORIGINAL_RUNNER_STANDALONE_URL\)[\s\S]*return;/);
});

test('desktop lazily embeds the pinned same-origin Runner with bounded recovery UI', () => {
  assert.match(source, /id="originalRunnerFrame"[\s\S]*src="about:blank"[\s\S]*title="MoltRunner"/);
  assert.match(source, /allow="fullscreen; screen-wake-lock"/);
  assert.match(source, /id="originalRunnerLoading"/);
  assert.match(source, /id="originalRunnerError"/);
  assert.match(source, /onclick="retryOriginalRunner\(\)"/);
  assert.match(source, /href="https:\/\/moltrunner\.vercel\.app\/"[\s\S]*target="_blank"[\s\S]*rel="noopener noreferrer"/);
  const block = between(source, "if(n==='originalrunner'){", "if(n==='gunner'){");
  assert.match(block, /frame\.getAttribute\('src'\) === 'about:blank'/);
  assert.match(block, /loadOriginalRunner\(\)/);
  const loader = between(source, 'function loadOriginalRunner(){', 'function retryOriginalRunner(){');
  assert.match(loader, /frame\.src = '\/original-runner\/\?embed=moltlab-v1'/);
  const sizing = between(source, 'function sizeOriginalRunnerFrame(){', 'function armOriginalRunnerFocusRecovery');
  assert.match(sizing, /scrollHeight/);
  assert.match(block, /sizeOriginalRunnerFrame\(\)/);
});

test('dedicated Runner bridge is path-scoped, inert on install, and lifecycle-safe', async () => {
  assert.match(bridgeSource, /\/original-runner\//);
  assert.match(source, /original-runner-bridge\.js\?v=original-runner-x1-realm-v2/);
  assert.doesNotMatch(bridgeSource, /\.click\(/);
  const bridge = require('../original-runner-bridge.js');
  const calls = { connect: 0, request: 0, sign: 0 };
  const account = { toString: () => 'RunnerAccount111111111111111111111111111111' };
  const native = {
    publicKey: account,
    connect() { calls.connect += 1; },
    request() { calls.request += 1; },
    signTransaction(tx) { calls.sign += 1; return tx; },
    signAllTransactions(txs) { calls.sign += 1; return txs; },
    signMessage(msg) { calls.sign += 1; return msg; },
    on() {},
    off() {},
  };
  const child = { location: { origin: 'https://moltlab.vercel.app', pathname: '/original-runner/' } };
  const frame = { contentWindow: child };
  const installed = bridge.installOriginalRunnerBridge({
    frame,
    hostOrigin: 'https://moltlab.vercel.app',
    provider: native,
    account,
    kind: 'x1Wallet',
    connected: true,
  });
  assert.equal(installed, true);
  assert.deepEqual(calls, { connect: 0, request: 0, sign: 0 });
  assert.equal((await child.x1Wallet.connect()).publicKey, account);
  assert.deepEqual(calls, { connect: 0, request: 0, sign: 0 });
  child.x1Wallet.signTransaction({ id: 1 });
  assert.equal(calls.sign, 1);

  const walletOwnedReplacement = { name: 'wallet-owned' };
  child.x1Wallet = walletOwnedReplacement;
  bridge.revokeOriginalRunnerBridge(frame);
  assert.equal(child.x1Wallet, walletOwnedReplacement);
  assert.equal(child.__moltlabOriginalRunnerBridge, undefined);

  const wrongFrame = { contentWindow: { location: { origin: 'https://evil.example', pathname: '/original-runner/' } } };
  assert.equal(bridge.installOriginalRunnerBridge({ frame: wrongFrame, hostOrigin: 'https://moltlab.vercel.app', provider: native, account, kind: 'x1Wallet', connected: true }), false);

  let current = true;
  const staleChild = { location: { origin: 'https://moltlab.vercel.app', pathname: '/original-runner/' } };
  const staleFrame = { contentWindow: staleChild };
  assert.equal(bridge.installOriginalRunnerBridge({
    frame: staleFrame,
    hostOrigin: 'https://moltlab.vercel.app',
    provider: native,
    account,
    kind: 'x1Wallet',
    connected: true,
    isCurrent: () => current,
  }), true);
  current = false;
  assert.throws(() => staleChild.x1Wallet.signTransaction({ id: 2 }), /wallet changed/i);
  assert.throws(() => staleChild.x1Wallet.signAllTransactions([{ id: 3 }]), /wallet changed/i);
  assert.throws(() => staleChild.x1Wallet.signMessage(new Uint8Array([1])), /wallet changed/i);
  assert.throws(() => staleChild.x1Wallet.request({ method: 'signTransaction' }), /wallet changed/i);
  assert.deepEqual(calls, { connect: 0, request: 0, sign: 1 });
});

test('Backpack bridge preserves the caller transaction and native receiver identity', async () => {
  const bridge = require(new URL('../original-runner-bridge.js', import.meta.url).pathname);
  const account = { toString: () => 'BackpackSigner11111111111111111111111111111' };
  const calls = [];
  const native = {
    publicKey: account,
    async signTransaction(payload) { calls.push({ receiver: this, payload }); return payload; },
  };
  const child = { location: { origin: 'https://moltlab.vercel.app', pathname: '/original-runner/' } };
  const frame = { contentWindow: child };
  assert.equal(bridge.installOriginalRunnerBridge({ frame, hostOrigin: 'https://moltlab.vercel.app', provider: native, account, kind: 'backpack', connected: true, isCurrent: () => true }), true);
  const transaction = { realm: 'caller', serialize() { return Uint8Array.from([1]); } };
  assert.equal(await child.backpack.signTransaction(transaction), transaction);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].receiver, native);
  assert.equal(calls[0].payload, transaction);
});

test('X1 bridge copies foreign-realm byte ranges into the host realm exactly once', async () => {
  const bridge = require(new URL('../original-runner-bridge.js', import.meta.url).pathname);
  const account = { toString: () => 'BridgeSigner1111111111111111111111111111111' };
  const calls = [];
  const native = {
    publicKey: account,
    async signTransaction(payload) { calls.push(['signTransaction', this, payload]); return { signed: true }; },
    async signMessage(payload) { calls.push(['signMessage', this, payload]); return { signature: true }; },
    async signAllTransactions(payloads) { calls.push(['signAllTransactions', this, payloads]); return payloads; },
  };
  const child = { location: { origin: 'https://moltlab.vercel.app', pathname: '/original-runner/' } };
  const frame = { contentWindow: child };
  assert.equal(bridge.installOriginalRunnerBridge({ frame, hostOrigin: 'https://moltlab.vercel.app', provider: native, account, kind: 'x1Wallet', connected: true, isCurrent: () => true }), true);

  const foreignBytes = runInNewContext(`(() => {
    const full = Uint8Array.from([9, 1, 2, 3, 255, 8]);
    return full.subarray(1, 5);
  })()`);
  const before = Array.from(foreignBytes);
  assert.equal(foreignBytes instanceof Uint8Array, false);
  assert.deepEqual(await child.x1Wallet.signTransaction(foreignBytes), { signed: true });
  assert.deepEqual(await child.x1Wallet.signMessage(foreignBytes), { signature: true });
  await child.x1Wallet.signAllTransactions([foreignBytes]);

  assert.equal(calls.length, 3);
  for (const [, receiver] of calls) assert.equal(receiver, native);
  const delivered = [calls[0][2], calls[1][2], calls[2][2][0]];
  for (const payload of delivered) {
    assert.ok(payload instanceof Uint8Array, 'native X1 must receive a host-realm Uint8Array');
    assert.deepEqual(Array.from(payload), [1, 2, 3, 255]);
    assert.notEqual(payload, foreignBytes);
  }
  assert.deepEqual(Array.from(foreignBytes), before, 'caller-owned bytes must not mutate');
});

test('X1 bridge uses intrinsic typed-array slots and rejects shadowed shared memory', async () => {
  const bridge = require(new URL('../original-runner-bridge.js', import.meta.url).pathname);
  const account = { toString: () => 'BridgeSigner1111111111111111111111111111111' };
  const calls = [];
  const native = {
    publicKey: account,
    async signTransaction(payload) { calls.push(payload); return payload; },
  };
  const child = { location: { origin: 'https://moltlab.vercel.app', pathname: '/original-runner/' } };
  const frame = { contentWindow: child };
  assert.equal(bridge.installOriginalRunnerBridge({ frame, hostOrigin: 'https://moltlab.vercel.app', provider: native, account, kind: 'x1Wallet', connected: true, isCurrent: () => true }), true);

  const shadowedTagBytes = runInNewContext(`(() => {
    const value = Uint8Array.from([5, 6, 7]);
    Object.defineProperty(value, Symbol.toStringTag, { value: 'Uint16Array' });
    Object.defineProperty(value, 'buffer', { value: new ArrayBuffer(99) });
    return value;
  })()`);
  await child.x1Wallet.signTransaction(shadowedTagBytes);
  assert.ok(calls[0] instanceof Uint8Array);
  assert.deepEqual(Array.from(calls[0]), [5, 6, 7]);

  const spoofedUint16 = runInNewContext(`(() => {
    const value = new Uint16Array([0x0201, 0x0403]);
    Object.defineProperty(value, Symbol.toStringTag, { value: 'Uint8Array' });
    return value;
  })()`);
  await child.x1Wallet.signTransaction(spoofedUint16);
  assert.equal(calls[1], spoofedUint16, 'non-Uint8Array payload identity must remain untouched');

  if (typeof SharedArrayBuffer === 'function') {
    const sharedBytes = runInNewContext(`(() => {
      const value = new Uint8Array(new SharedArrayBuffer(4));
      Object.defineProperty(value, 'buffer', { value: new ArrayBuffer(4) });
      return value;
    })()`, { SharedArrayBuffer });
    assert.throws(() => child.x1Wallet.signTransaction(sharedBytes), /SharedArrayBuffer/i);
    assert.equal(calls.length, 2, 'shared memory must be rejected before native X1 invocation');
  }
});

test('X1 bridge resists intrinsic call-property tampering', async () => {
  const bridge = require(new URL('../original-runner-bridge.js', import.meta.url).pathname);
  const account = { toString: () => 'BridgeSigner1111111111111111111111111111111' };
  let nativeCalls = 0;
  const native = { publicKey: account, async signTransaction(payload) { nativeCalls += 1; return payload; } };
  const child = { location: { origin: 'https://moltlab.vercel.app', pathname: '/original-runner/' } };
  const frame = { contentWindow: child };
  assert.equal(bridge.installOriginalRunnerBridge({ frame, hostOrigin: 'https://moltlab.vercel.app', provider: native, account, kind: 'x1Wallet', connected: true, isCurrent: () => true }), true);

  const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
  const functions = [
    Object.getOwnPropertyDescriptor(typedArrayPrototype, Symbol.toStringTag).get,
    Object.getOwnPropertyDescriptor(typedArrayPrototype, 'buffer').get,
    Object.getOwnPropertyDescriptor(typedArrayPrototype, 'byteOffset').get,
    Object.getOwnPropertyDescriptor(typedArrayPrototype, 'byteLength').get,
    Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength').get,
    Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength').get,
    Uint8Array.prototype.set,
  ];
  const descriptors = functions.map(fn => Object.getOwnPropertyDescriptor(fn, 'call'));
  const replacements = [
    () => 'Uint8Array',
    value => value.buffer,
    value => value.byteOffset,
    value => value.byteLength,
    () => 4,
    () => { throw new TypeError('not shared'); },
    target => target.fill(0),
  ];
  try {
    functions.forEach((fn, index) => Object.defineProperty(fn, 'call', { configurable: true, writable: true, value: replacements[index] }));
    const sharedBytes = runInNewContext(`(() => {
      const value = new Uint8Array(new SharedArrayBuffer(4));
      Object.defineProperty(value, 'buffer', { value: new ArrayBuffer(4) });
      return value;
    })()`, { SharedArrayBuffer });
    assert.throws(() => child.x1Wallet.signTransaction(sharedBytes), /SharedArrayBuffer/i);
    assert.equal(nativeCalls, 0);
  } finally {
    functions.forEach((fn, index) => {
      if (descriptors[index]) Object.defineProperty(fn, 'call', descriptors[index]);
      else delete fn.call;
    });
  }
});

test('X1 batch signing ignores overridden map and rechecks wallet after conversion', async () => {
  const bridge = require(new URL('../original-runner-bridge.js', import.meta.url).pathname);
  const account = { toString: () => 'BridgeSigner1111111111111111111111111111111' };
  let current = true;
  let nativeCalls = 0;
  const native = { publicKey: account, async signAllTransactions(payloads) { nativeCalls += 1; return payloads; } };
  const child = { location: { origin: 'https://moltlab.vercel.app', pathname: '/original-runner/' } };
  const frame = { contentWindow: child };
  assert.equal(bridge.installOriginalRunnerBridge({ frame, hostOrigin: 'https://moltlab.vercel.app', provider: native, account, kind: 'x1Wallet', connected: true, isCurrent: () => current }), true);

  const foreignBytes = runInNewContext('Uint8Array.from([1, 2, 3])');
  const batch = [];
  Object.defineProperty(batch, 0, { enumerable: true, configurable: true, get() { current = false; return foreignBytes; } });
  batch.length = 1;
  batch.map = () => { throw new Error('caller-controlled map must not run'); };
  assert.throws(() => child.x1Wallet.signAllTransactions(batch), /wallet changed/i);
  assert.equal(nativeCalls, 0, 'wallet changes during conversion must block the native signer');
});

test('confirmed X1Bench link is visible inside the gameplay window and clears on the next run', () => {
  const canvasStart = runnerIndexSource.indexOf('<div class="canvas-wrap">');
  const linkSlot = runnerIndexSource.indexOf('id="tx-link-slot"');
  const controlsStart = runnerIndexSource.indexOf('<div class="controls">');
  assert.ok(canvasStart >= 0 && linkSlot > canvasStart && linkSlot < controlsStart, 'transaction link slot must be inside the canvas window');
  assert.match(runnerIndexSource, /styles\.css\?v=x1bench-overlay-2/);
  assert.match(runnerIndexSource, /game\.js\?v=x1bench-overlay-2/);
  assert.match(runnerIndexSource, /id="overlay"[\s\S]*class="overlay-content"[\s\S]*id="tx-link-slot"/);
  assert.match(runnerStylesSource, /\.overlay-content\s*\{[\s\S]*display:\s*flex;[\s\S]*flex-direction:\s*column;/);
  assert.match(runnerStylesSource, /\.tx-link-slot\s*\{[\s\S]*position:\s*static;/);
  assert.match(runnerGameSource, /txLinkSlot:\s*document\.getElementById\("tx-link-slot"\)/);
  assert.match(runnerGameSource, /ui\.txLinkSlot\.replaceChildren\(link\);[\s\S]*ui\.txLinkSlot\.classList\.remove\("hidden"\)/);
  assert.doesNotMatch(runnerGameSource, /ui\.status\.append\(document\.createElement\("br"\), link\)/);
  assert.match(runnerGameSource, /function resetGame\(\)[\s\S]*clearClaimTransactionLink\(\)/);
});

test('wallet lifecycle synchronizes an already-loaded Runner without automatic consequential action', () => {
  assert.match(source, /function syncOriginalRunnerWalletBridge\(\)/);
  assert.match(source, /syncOriginalRunnerWalletBridge\(\);[\s\S]*syncMoltwingWalletBridge\(\);/);
  const bridgeBlock = between(source, 'function syncOriginalRunnerWalletBridge(){', 'function isOriginalRunnerPhone(){');
  assert.match(bridgeBlock, /hasDirectWallet/);
  assert.match(bridgeBlock, /installed \|\| hasDirectWallet/);
  assert.doesNotMatch(bridgeBlock, /signTransaction\(|request\(|\.click\(/);
});

test('mounted Runner runtime has the exact pinned browser-only file set', async () => {
  const expected = ['index.html','styles.css','game.js','config.js','wallet-adapter.mjs','mobile-layout.mjs','global-stats.mjs'];
  for (const file of expected) {
    const data = await readOptional(`original-runner/${file}`);
    assert.ok(data.length > 0, `missing original-runner/${file}`);
  }
});

test('mounted Runner files match the pinned embedded manifest with explicit overrides', async () => {
  const raw = await readOptional('ORIGINAL-RUNNER-EMBED-MANIFEST.json');
  assert.ok(raw, 'missing Runner embed manifest');
  const manifest = JSON.parse(raw);
  assert.equal(manifest.source.deploymentId, 'dpl_EiJrfFjZ44zmYzHudptvvEsQqpdQ');
  assert.equal(manifest.source.canonicalUrl, 'https://moltrunner.vercel.app/');
  assert.deepEqual(manifest.embeddedOverrides, ['index.html', 'styles.css', 'game.js']);
  for (const [file, expected] of Object.entries(manifest.files)) {
    const data = await readFile(new URL(`original-runner/${file}`, root));
    assert.equal(data.byteLength, expected.bytes, `${file} byte count`);
    assert.equal(createHash('sha256').update(data).digest('hex'), expected.sha256, `${file} sha256`);
  }
  assert.equal(Object.keys(manifest.files).length, 7);
});

test('Vercel routes the mounted Runner before the host fallback', () => {
  const routes = vercel.routes.map(route => `${route.src}=>${route.dest}`);
  const entry = routes.indexOf('/original-runner/?=>/original-runner/index.html');
  const assets = routes.indexOf('/original-runner/(.*)=>/original-runner/$1');
  const fallback = routes.findIndex(route => route.startsWith('/(.*)=>'));
  assert.ok(entry >= 0 && assets > entry && fallback > assets, routes.join('\n'));
});
