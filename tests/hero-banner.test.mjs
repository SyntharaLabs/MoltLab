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

test('MoltLab hero uses the supplied Moltlings world banner responsively', () => {
  assert.match(html, /<header class="moltlab-hero" aria-label="MoltLab">/);
  assert.match(html, /src="\/img\/moltlab-world-banner\.png"/);
  assert.match(html, /width="4600" height="1150"/);
  assert.match(html, /\.moltlab-hero\{[^}]*height:clamp\(230px,25vw,460px\)/s);
  assert.match(html, /\.moltlab-hero__image\{[^}]*object-fit:cover;object-position:center/s);
  assert.match(html, /@media\(max-width:768px\)\{[^}]*\.moltlab-hero[^}]*25vw[^}]*\}[^}]*\.moltlab-hero__image\{object-fit:contain;object-position:center\}/s);
  assert.match(html, /\.moltlab-hero::before\{[^}]*moltlab-world-banner\.png[^}]*blur\(28px\)/s);
  assert.ok(banner.length > 5_000_000, 'banner asset should be the exact supplied high-resolution PNG');
  assert.equal(createHash('sha256').update(banner).digest('hex'), '42e3f7ca98dff634c55ada887898db3a6db5a5928f07341705bb4b93dcf0647c');
});

test('MoltLab footer links to X1 BEES and the AGI Telegram', () => {
  assert.match(html, /href="https:\/\/x1bees\.vercel\.app\/"[^>]*>X1 BEES ↗<\/a>/);
  assert.match(html, /href="https:\/\/t\.me\/AGI_on_X1"[^>]*>AGI Telegram ↗<\/a>/);
});
