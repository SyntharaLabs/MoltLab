/**
 * GET /api/get-moltling?wallet=<address>&network=mainnet
 * Returns moltling data for agents to load their pet state.
 * Uses anon key (SELECT-only RLS).
 */
const SUPA_URL = 'https://ehhzchtgbhbomquytywy.supabase.co';
const SUPA_ANON = 'sb_publishable_g3O3bt7c4nZGbcmgttu7zA_92DDDLzK';

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });

  const wallet = req.query.wallet;
  const network = req.query.network || 'mainnet';
  if (!wallet) return res.status(400).json({ error: 'wallet required' });

  const ownerKey = `${network}:${wallet}`;
  
  try {
    const resp = await fetch(
      `${SUPA_URL}/rest/v1/moltlings?owner_wallet=eq.${encodeURIComponent(ownerKey)}&select=*`,
      { headers: { 'apikey': SUPA_ANON, 'Authorization': `Bearer ${SUPA_ANON}` } }
    );
    const data = await resp.json();
    return res.status(200).json({ wallet, network, moltlings: data });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
};
