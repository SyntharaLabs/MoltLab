const RPC_URL = process.env.X1_RPC || 'https://rpc.mainnet.x1.xyz';
const AGI_MINT = '7SXmUpcBGSAwW5LmtzQVF9jHswZ7xzmdKqWa4nDgL3ER';
const DECIMALS = 9n;
const SCALE = 10n ** DECIMALS;

// Verified X1 mainnet launch history:
// 1B AGI minted, then 500M AGI permanently burned during launch setup.
// Product burn accounting starts from the resulting 500M post-launch supply.
const POST_LAUNCH_SUPPLY_RAW = 500_000_000n * SCALE;

function decimalFromRaw(raw) {
  const whole = raw / SCALE;
  const fraction = (raw % SCALE).toString().padStart(Number(DECIMALS), '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

function burnedFromSupplyRaw(currentSupplyRaw) {
  const current = BigInt(currentSupplyRaw);
  if (current < 0n || current > POST_LAUNCH_SUPPLY_RAW) {
    throw new RangeError('AGI supply is outside the verified post-launch range');
  }
  return decimalFromRaw(POST_LAUNCH_SUPPLY_RAW - current);
}

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const rpcResponse = await fetch(RPC_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenSupply',
        params: [AGI_MINT, { commitment: 'confirmed' }],
      }),
    });
    if (!rpcResponse.ok) throw new Error(`X1 RPC HTTP ${rpcResponse.status}`);
    const rpc = await rpcResponse.json();
    if (rpc.error) throw new Error(rpc.error.message || 'X1 RPC error');
    const value = rpc?.result?.value;
    if (!value || Number(value.decimals) !== Number(DECIMALS)) throw new Error('Unexpected AGI mint response');

    const burned = burnedFromSupplyRaw(value.amount);
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=60');
    return res.status(200).json({
      burned,
      burnedFloor: Number(burned.split('.')[0]),
      currentSupply: decimalFromRaw(BigInt(value.amount)),
      postLaunchSupply: decimalFromRaw(POST_LAUNCH_SUPPLY_RAW),
      mint: AGI_MINT,
      network: 'X1 Mainnet',
      source: 'getTokenSupply',
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'Unable to read AGI supply', detail: error?.message || String(error) });
  }
}

module.exports = handler;
module.exports.POST_LAUNCH_SUPPLY_RAW = POST_LAUNCH_SUPPLY_RAW;
module.exports.burnedFromSupplyRaw = burnedFromSupplyRaw;
module.exports.decimalFromRaw = decimalFromRaw;
