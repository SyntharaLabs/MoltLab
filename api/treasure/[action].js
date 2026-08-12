// Consolidated compatibility handler for the retired Village treasure routes.
// Preserves the exact public responses while using one Vercel function slot.

const POST_ACTIONS = new Set(['claim', 'confirm', 'dig', 'hide', 'reset', 'smash']);
const CRON_ACTIONS = new Set(['hide', 'reset']);

module.exports = async function handler(req, res) {
  const rawAction = req.query?.action;
  const action = Array.isArray(rawAction) ? rawAction[0] : rawAction;
  const isPost = POST_ACTIONS.has(action);

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', isPost ? 'POST, OPTIONS' : 'GET, OPTIONS');
  if (isPost) {
    res.setHeader('Access-Control-Allow-Headers', CRON_ACTIONS.has(action)
      ? 'Content-Type, x-cron-secret'
      : 'Content-Type');
  }

  if (req.method === 'OPTIONS') return res.status(200).end();

  if (isPost && req.method !== 'POST') {
    const body = action === 'dig'
      ? { found: false, retired: true, error: 'POST only' }
      : { ok: false, retired: true, error: 'POST only' };
    return res.status(405).json(body);
  }

  switch (action) {
    case 'claim':
    case 'confirm':
      return res.status(410).json({ ok: false, retired: true, error: 'Village treasure retired' });
    case 'dig':
      return res.json({ found: false, retired: true, message: 'Village treasure retired' });
    case 'hide':
      return res.json({ ok: false, retired: true, reason: 'Village treasure retired' });
    case 'reset':
      return res.json({ ok: true, retired: true, message: 'Village treasure retired' });
    case 'smash':
      return res.json({ ok: false, persisted: false, retired: true });
    case 'status':
      return res.json({ active: false, treasures: [], retired: true, message: 'Village treasure retired' });
    case 'tiles':
      return res.json({ smashed: [], retired: true });
    default:
      return res.status(404).json({ retired: true, error: 'Unknown treasure route' });
  }
};
