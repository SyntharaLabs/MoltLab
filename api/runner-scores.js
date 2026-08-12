// MoltRunner Global Leaderboard API
// GET /api/runner-scores — top 50 players with full stats
// POST /api/runner-scores — submit a run (updates cumulative stats)
const SUPA_URL = 'https://ehhzchtgbhbomquytywy.supabase.co';
const SUPA_ANON = 'sb_publishable_g3O3bt7c4nZGbcmgttu7zA_92DDDLzK';
const SCORES_KEY = 'runner_leaderboard_v2';

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (req.method === 'GET') {
    try {
      const resp = await fetch(`${SUPA_URL}/rest/v1/kv?key=eq.${SCORES_KEY}&select=value`, {
        headers: { 'apikey': SUPA_ANON, 'Authorization': `Bearer ${SUPA_ANON}` }
      });
      const rows = await resp.json();
      let players = [];
      if (rows && rows.length > 0 && rows[0].value) {
        players = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
      }
      // Sort by total score descending
      players.sort((a, b) => b.totalScore - a.totalScore);
      return res.status(200).json({ scores: players.slice(0, 50) });
    } catch (e) {
      return res.status(200).json({ scores: [] });
    }
  }

  if (req.method === 'POST') {
    if (!SERVICE_KEY) return res.status(500).json({ error: 'Service key not configured' });
    const { wallet, score, wave, agiBurned, x1xMinted } = req.body || {};
    if (!wallet || typeof score !== 'number') {
      return res.status(400).json({ error: 'Missing wallet or score' });
    }
    const runScore = Math.max(0, Math.min(999999, Math.round(score)));
    const runWave = Math.max(1, Math.min(999, Math.round(wave || 1)));
    const runAgi = typeof agiBurned === 'number' ? Math.max(0, agiBurned) : 0;
    const runX1x = typeof x1xMinted === 'number' ? Math.max(0, x1xMinted) : 0;

    try {
      // Read current leaderboard
      const getResp = await fetch(`${SUPA_URL}/rest/v1/kv?key=eq.${SCORES_KEY}&select=value`, {
        headers: { 'apikey': SERVICE_KEY, 'Authorization': `Bearer ${SERVICE_KEY}` }
      });
      const rows = await getResp.json();
      let players = [];
      if (rows && rows.length > 0 && rows[0].value) {
        players = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
      }

      // Find or create player entry
      let player = players.find(p => p.wallet === wallet);
      if (!player) {
        player = {
          wallet: String(wallet).slice(0, 48),
          bestScore: 0,
          bestWave: 0,
          totalScore: 0,
          totalGames: 0,
          totalAgiBurned: 0,
          totalX1xMinted: 0,
          lastPlayed: null
        };
        players.push(player);
      }

      // Update cumulative stats
      player.totalScore += runScore;
      player.totalGames += 1;
      player.totalAgiBurned = (player.totalAgiBurned || 0) + runAgi;
      player.totalX1xMinted = (player.totalX1xMinted || 0) + runX1x;
      if (runScore > player.bestScore) player.bestScore = runScore;
      if (runWave > player.bestWave) player.bestWave = runWave;
      player.lastPlayed = new Date().toISOString();

      // Sort and trim
      players.sort((a, b) => b.totalScore - a.totalScore);
      const top200 = players.slice(0, 200);

      // Upsert
      const exists = rows && rows.length > 0;
      const method = exists ? 'PATCH' : 'POST';
      const url = exists
        ? `${SUPA_URL}/rest/v1/kv?key=eq.${SCORES_KEY}`
        : `${SUPA_URL}/rest/v1/kv`;
      const body = exists
        ? { value: JSON.stringify(top200) }
        : { key: SCORES_KEY, value: JSON.stringify(top200) };

      await fetch(url, {
        method,
        headers: {
          'apikey': SERVICE_KEY, 'Authorization': `Bearer ${SERVICE_KEY}`,
          'Content-Type': 'application/json', 'Prefer': 'return=minimal'
        },
        body: JSON.stringify(body)
      });

      const rank = top200.findIndex(p => p.wallet === wallet) + 1;
      const isNewBest = runScore >= player.bestScore;
      return res.status(200).json({
        success: true,
        newHighScore: isNewBest,
        rank,
        stats: { bestScore: player.bestScore, bestWave: player.bestWave, totalScore: player.totalScore, totalGames: player.totalGames }
      });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
