// MoltLab Sync Moltling API
// Server-side endpoint for writing moltling data to Supabase.
// Anon role is SELECT-only; all writes go through this endpoint using the service_role key.
// Validates data sanity, rate-limits per mint, and clamps values.

const SUPA_URL = 'https://ehhzchtgbhbomquytywy.supabase.co';

// Simple in-memory rate limiter: 1 sync per mint per 5 seconds
const _rateMap = new Map();
const RATE_LIMIT_MS = 5000;

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SERVICE_KEY) return res.status(500).json({ error: 'Service key not configured' });

  const { moltling } = req.body || {};
  if (!moltling) return res.status(400).json({ error: 'Missing moltling data' });

  // Validate mint_address — must look like a Solana pubkey (base58, 32-44 chars)
  const mint = String(moltling.mint_address || '');
  if (mint.length < 32 || mint.length > 48 || !/^[1-9A-HJ-NP-Za-km-z]+$/.test(mint)) {
    return res.status(400).json({ error: 'Invalid mint_address format' });
  }

  // Validate owner_wallet format: network:base58pubkey
  const owner = String(moltling.owner_wallet || '');
  const ownerMatch = owner.match(/^(mainnet|testnet):([1-9A-HJ-NP-Za-km-z]{32,48})$/);
  if (!ownerMatch) {
    return res.status(400).json({ error: 'Invalid owner_wallet format' });
  }

  // Rate limit per mint_address
  const now = Date.now();
  const lastSync = _rateMap.get(mint) || 0;
  if (now - lastSync < RATE_LIMIT_MS) {
    return res.status(429).json({ error: 'Rate limited — wait before syncing again' });
  }
  _rateMap.set(mint, now);
  // Clean old entries periodically
  if (_rateMap.size > 10000) {
    for (const [k, v] of _rateMap) { if (now - v > 60000) _rateMap.delete(k); }
  }

  // Sanitize and clamp values
  const safe = {
    mint_address:   mint,
    owner_wallet:   owner,
    name:           String(moltling.name || 'Moltling').slice(0, 32),
    class_name:     String(moltling.class_name || 'Unknown').slice(0, 20),
    level:          clamp(Math.round(Number(moltling.level) || 1), 1, 999),
    power:          clamp(Math.round(Number(moltling.power) || 0), 0, 99999),
    health:         clamp(Math.round(Number(moltling.health) || 100), 0, 999),
    hunger:         clamp(Math.round(Number(moltling.hunger) || 0), 0, 100),
    energy:         clamp(Math.round(Number(moltling.energy) || 100), 0, 100),
    happiness:      clamp(Math.round(Number(moltling.happiness) || 100), 0, 100),
    wins:           clamp(Math.round(Number(moltling.wins) || 0), 0, 999999),
    losses:         clamp(Math.round(Number(moltling.losses) || 0), 0, 999999),
    agi_burned:     clamp(Math.round(Number(moltling.agi_burned) || 0), 0, 999999999),
    abilities:      Array.isArray(moltling.abilities) ? moltling.abilities.slice(0, 20) : [],
    traits:         (typeof moltling.traits === 'object' && moltling.traits !== null) ? moltling.traits : {},
    equipped_items: Array.isArray(moltling.equipped_items) ? moltling.equipped_items.slice(0, 10) : [],
    image_url:      String(moltling.image_url || '').slice(0, 512),
  };

  // Upsert via Supabase REST API with service_role key (bypasses RLS).
  // One durable path for both first-time mints and later stat syncs.
  try {
    const upsertResp = await fetch(`${SUPA_URL}/rest/v1/moltlings?on_conflict=mint_address`, {
      method: 'POST',
      headers: {
        'apikey': SERVICE_KEY,
        'Authorization': `Bearer ${SERVICE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify([safe]),
    });

    if (!upsertResp.ok) {
      const errText = await upsertResp.text();
      console.error('[sync-moltling] Supabase upsert failed:', upsertResp.status, errText);
      return res.status(500).json({ error: 'Database write failed' });
    }

    const rows = await upsertResp.json().catch(() => []);
    if (!Array.isArray(rows) || rows.length === 0) {
      console.error('[sync-moltling] Upsert returned no rows for mint:', mint);
      return res.status(500).json({ error: 'Database write returned no row' });
    }

    return res.status(200).json({ success: true, moltling: rows[0] });
  } catch (e) {
    console.error('[sync-moltling] Error:', e.message);
    return res.status(500).json({ error: e.message });
  }
};

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
