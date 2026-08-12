import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const html = readFileSync(join(root, 'index.html'), 'utf8');
const banner = readFileSync(join(root, 'img', 'moltlab-world-banner.png'));

test('MoltLab hero uses the corrected banner in a half-height vertical scroller', () => {
  assert.match(html, /<header class="moltlab-hero" aria-label="Scrollable MoltLab banner" tabindex="0"/);
  assert.match(html, /src="\/img\/moltlab-world-banner\.png"/);
  assert.match(html, /width="4600" height="1150"/);
  assert.match(html, /\.moltlab-hero\{[^}]*overflow-y:auto[^}]*height:clamp\(115px,12\.5vw,230px\)/s);
  assert.match(html, /\.moltlab-hero__image\{[^}]*width:100%;height:auto[^}]*object-fit:contain;object-position:center/s);
  assert.match(html, /@media\(max-width:768px\)\{[^}]*\.moltlab-hero[^}]*height:clamp\(55px,12\.5vw,105px\)/s);
  assert.match(html, /\.moltlab-hero::before\{content:none\}/);
  assert.ok(banner.length > 5_000_000, 'corrected banner should retain the full high-resolution source');
  assert.equal(createHash('sha256').update(banner).digest('hex'), 'a656c849baf0b44eff370d8faaaa844d9c0aa4ad325289c5a843818a4d5a3389');
});

test('MoltLab footer links to X1 BEES and the AGI Telegram', () => {
  assert.match(html, /href="https:\/\/x1bees\.vercel\.app\/"[^>]*>X1 BEES ↗<\/a>/);
  assert.match(html, /href="https:\/\/t\.me\/AGI_on_X1"[^>]*>AGI Telegram ↗<\/a>/);
});
