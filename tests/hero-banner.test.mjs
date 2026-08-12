import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const html = readFileSync(join(root, 'index.html'), 'utf8');
const banner = readFileSync(join(root, 'img', 'moltlab-hero-banner.jpg'));

test('MoltLab hero uses the exact responsive banner and removes the old text hero', () => {
  assert.match(html, /<header class="moltlab-hero" aria-label="MoltLab">/);
  assert.match(html, /src="\/img\/moltlab-hero-banner\.jpg"/);
  assert.match(html, /width="2380" height="912"/);
  assert.match(html, /\.moltlab-hero\{[^}]*height:clamp\(250px,24vw,350px\)/s);
  assert.match(html, /\.moltlab-hero__image\{[^}]*object-fit:cover;object-position:center 64%/s);
  assert.match(html, /@media\(max-width:480px\)\{[^}]*\.moltlab-hero[^}]*49vw[^}]*\}[^}]*\.moltlab-hero__image\{object-fit:contain;object-position:center\}/s);
  assert.match(html, /\.moltlab-hero::before\{[^}]*moltlab-hero-banner\.jpg[^}]*blur\(28px\)/s);
  assert.match(html, /linear-gradient\(180deg,[^}]*rgba\(8,12,24,\.92\)/s);
  assert.doesNotMatch(html, /Hatch · Nurture · Battle on X1 Chain/);
  assert.ok(banner.length > 400_000, 'banner asset should be the accepted 2x high-resolution source');
  assert.equal(createHash('sha256').update(banner).digest('hex'), '3f19078dcfc3250e84231fb490b0a8183f5fc5e1086e7ae2b2bc600c72c247f9');
});
