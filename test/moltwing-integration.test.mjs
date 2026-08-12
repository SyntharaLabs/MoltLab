import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");
const vercel = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
const vercelIgnore = await readFile(new URL("../.vercelignore", import.meta.url), "utf8");

function between(text, start, end) {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  assert.ok(from >= 0, `missing ${start}`);
  assert.ok(to > from, `missing ${end} after ${start}`);
  return text.slice(from, to);
}

test("MOLTWING is ordered between MOLTMAN and MOLTBRICK in navigation and content", () => {
  const moltmanTab = source.indexOf('id="tab-moltman"');
  const moltwingTab = source.indexOf('id="tab-moltwing"');
  const moltbrickTab = source.indexOf('id="tab-moltbrick"');
  assert.ok(moltmanTab >= 0 && moltwingTab > moltmanTab && moltbrickTab > moltwingTab);

  const moltmanSection = source.indexOf('id="sec-moltman"');
  const moltwingSection = source.indexOf('id="sec-moltwing"');
  const moltbrickSection = source.indexOf('id="sec-moltbrick"');
  assert.ok(moltmanSection >= 0 && moltwingSection > moltmanSection && moltbrickSection > moltwingSection);

  assert.match(source, /'runner','gunner','moltman','moltwing','moltbrick'/);
  assert.doesNotMatch(source, /'moltbrick','spectate'/);
});

test("MoltWing reuses the existing wallpaper-wrapped portal treatment", () => {
  const section = between(source, '<!-- MOLTWING -->', '<!-- MOLTBRICK -->');
  assert.match(section, /id="sec-moltwing" style="max-width:none;margin:0 -24px;padding:0 24px"/);
  assert.match(section, /position:relative;width:100%;border-radius:12px;overflow:hidden;border:1px solid rgba\(0,212,255,\.15\);background:#050810;box-shadow:0 0 30px rgba\(0,212,255,\.06\),0 0 60px rgba\(164,125,255,\.04\)" id="moltwingWrap"/);
  assert.match(section, /id="moltwingFrame"[\s\S]*src="about:blank"[\s\S]*title="MoltWing"/);
});

test("desktop lazy-loads same-origin MoltWing while phones use the proven top-level site", () => {
  assert.match(source, /const MOLTWING_STANDALONE_URL = 'https:\/\/moltwing\.vercel\.app\/';/);
  assert.match(source, /window\.location\.assign\(MOLTWING_STANDALONE_URL\)/);
  const block = between(source, "if(n==='moltwing'){", "if(n==='moltbrick'){");
  assert.match(block, /frame\.src = '\/moltwing\/\?embed=moltlab-v1'/);
  assert.doesNotMatch(block, /window\.open\(/);
});

test("Windows touch and MSI Claw remain on the desktop embed path", () => {
  const classifier = between(source, 'function isMoltwingPhone(){', 'function pauseMoltwingIframe(){');
  const windowsGuard = classifier.indexOf('if(isWindows) return false;');
  const touchFallback = classifier.indexOf('window.innerWidth <= 767');
  assert.match(classifier, /const isWindows = \/Windows\|Win32\|Win64\/i\.test\(`\$\{navigator\.userAgent \|\| ''\} \$\{navigator\.platform \|\| ''\}`\);/);
  assert.ok(windowsGuard >= 0 && touchFallback > windowsGuard);

  const classify = ({ userAgent, platform, width, coarse, touchPoints, mobile = false }) =>
    Function('window', 'navigator', `${classifier}; return isMoltwingPhone();`)(
      { innerWidth: width, MOLT_PLATFORM: { mobile }, matchMedia: () => ({ matches: coarse }) },
      { userAgent, platform, maxTouchPoints: touchPoints },
    );
  assert.equal(classify({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32', width: 600, coarse: true, touchPoints: 10, mobile: true }), false);
  assert.equal(classify({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS)', platform: 'iPhone', width: 390, coarse: true, touchPoints: 5, mobile: true }), true);
  assert.equal(classify({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', width: 1440, coarse: false, touchPoints: 0 }), false);
});

test("MoltWing has a dedicated inert wallet bridge and tab selection owns no consequential action", () => {
  const bridge = between(source, 'function injectMoltwingWalletBridge(frame){', 'function sizeMoltwingFrame(){');
  for (const forbidden of [/\.click\s*\(/, /\.connect\s*\(/, /\.request\s*\(/, /\.signTransaction\s*\(/, /\.signAllTransactions\s*\(/, /\.signMessage\s*\(/]) {
    assert.doesNotMatch(bridge, forbidden);
  }
  const block = between(source, "if(n==='moltwing'){", "if(n==='moltbrick'){");
  assert.match(block, /injectMoltwingWalletBridge\(frame\)/);
  assert.doesNotMatch(block, /injectRunnerWalletBridge|\.click\s*\(|connectX1|connectWallet|signTransaction|claim|continue|burn/i);
});

test("MoltWing bridge revokes its owned provider before checking current wallet availability", () => {
  const bridge = between(source, 'function injectMoltwingWalletBridge(frame){', 'function sizeMoltwingFrame(){');
  const priorBridge = bridge.indexOf('const previousBridge = iw.__moltlabMoltwingBridge;');
  const revoke = bridge.indexOf('delete iw[previousBridge.kind];');
  const availabilityGuard = bridge.indexOf('if(!_walletProvider || !_walletPubkey || !G.wallet?.connected) return;');
  assert.ok(priorBridge >= 0 && revoke > priorBridge);
  assert.match(bridge, /if\(iw\[previousBridge\.kind\] === previousBridge\.provider\)\s*delete iw\[previousBridge\.kind\];/);
  assert.match(bridge, /Object\.freeze\(\{ account: _walletPubkey\.toString\(\), kind: key, provider: _walletProvider \}\)/);
  assert.ok(availabilityGuard > revoke, 'bridge cleanup must precede the disconnected-wallet return');
});

test("wallet account changes and disconnects synchronize a loaded MoltWing iframe off-tab", () => {
  const accountChanged = between(source, "p.on('accountChanged', (newPubkey) => {", 'function getX1Connection()');
  const disconnect = between(source, 'function disconnectWallet() {', 'async function connectWallet()');
  const sync = between(source, 'function syncMoltwingWalletBridge(){', 'function sizeMoltwingFrame(){');
  assert.match(sync, /injectMoltwingWalletBridge\(frame\)/);
  assert.match(accountChanged, /syncMoltwingWalletBridge\(\);/);
  assert.match(disconnect, /_walletProvider = null;[\s\S]*_walletPubkey = null;[\s\S]*syncMoltwingWalletBridge\(\);/);
});

test("MoltWing lifecycle clears held input and resumes only a MoltLab-owned pause", () => {
  const pause = between(source, 'function pauseMoltwingIframe(){', 'function resumeMoltwingIframe(){');
  const resume = between(source, 'function resumeMoltwingIframe(){', '// Track previous tab for lazy cleanup');
  assert.match(pause, /dispatchEvent\(new iw\.Event\('blur'\)\)/);
  assert.match(pause, /getAttribute\('aria-label'\) === 'Pause'/);
  assert.match(pause, /moltwingAutoPaused = 'true'/);
  assert.match(resume, /moltwingAutoPaused !== 'true'/);
  assert.match(resume, /getAttribute\('aria-label'\) === 'Resume'/);
  assert.match(source, /if \(_prevTab === 'moltwing' && n !== 'moltwing'\) pauseMoltwingIframe\(\);/);
  assert.match(source, /if \(n === 'moltwing' && _prevTab !== 'moltwing'\) resumeMoltwingIframe\(\);/);
});

test("MoltWing restores keyboard ownership when the player clicks back into the embedded game", () => {
  const recovery = between(source, 'function armMoltwingFocusRecovery(frame){', 'function sizeMoltwingFrame(){');
  assert.match(recovery, /const game = doc\.getElementById\('game'\);/);
  assert.match(recovery, /game\.tabIndex = -1;/);
  assert.match(recovery, /doc\.addEventListener\('pointerdown', restore, true\);/);
  assert.match(recovery, /iw\.focus\(\);/);
  assert.match(recovery, /game\.focus\(\{ preventScroll: true \}\);/);
  assert.match(recovery, /__moltlabMoltwingFocusRecovery/);
  assert.match(source, /injectMoltwingWalletBridge\(frame\);\s*armMoltwingFocusRecovery\(frame\);\s*sizeMoltwingFrame\(\);/);
  assert.match(source, /} else if\(frame\) \{\s*injectMoltwingWalletBridge\(frame\);\s*armMoltwingFocusRecovery\(frame\);/);
});

test("Vercel routes the mounted game and isolated leaderboard before fallback routes", () => {
  const routes = vercel.routes.map(({ src, dest }) => `${src} -> ${dest}`);
  const api = routes.indexOf('/api/leaderboard -> /api/leaderboard/index.js');
  const genericApi = routes.indexOf('/api/(.*) -> /api/$1');
  const gameRoot = routes.indexOf('/moltwing/? -> /moltwing/index.html');
  const gameFiles = routes.indexOf('/moltwing/(.*) -> /moltwing/$1');
  const fallback = routes.indexOf('/(.*) -> /index.html');
  assert.ok(api >= 0 && api < genericApi);
  assert.ok(gameRoot >= 0 && gameFiles > gameRoot && fallback > gameFiles);
});

test("mobile CSS keeps MoltWing out of an embedded phone viewport", () => {
  assert.match(source, /\.is-mobile #sec-moltwing \{ display: none !important; \}/);
});

test("Vercel ignore rules preserve MoltWing cache pickup assets", () => {
  assert.match(vercelIgnore, /^\/cache$/m);
  assert.doesNotMatch(vercelIgnore, /^cache$/m);
});
