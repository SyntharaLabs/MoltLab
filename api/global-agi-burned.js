const RPC_URL = process.env.X1_RPC || 'https://rpc.mainnet.x1.xyz';
const AGI_MINT = '7SXmUpcBGSAwW5LmtzQVF9jHswZ7xzmdKqWa4nDgL3ER';
const MOLTLAB_REWARD_PROGRAM = 'BtEdQBkQQMs1u1wFaMutrzVu54FyQrVWaRf2qpbxWqi4';
const MOLTLAB_REWARD_STATE = '5Har2Phjkr4geSchiQLcMMw7Y913srUwnfN8Ks3v41Sv';
const DECIMALS = 9n;
const SCALE = 10n ** DECIMALS;
const TOTAL_AGI_BURNED_OFFSET = 8 + 32 * 3 + 8 * 5;

function decimalFromRaw(raw) {
  const whole = raw / SCALE;
  const fraction = (raw % SCALE).toString().padStart(Number(DECIMALS), '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

function programBurnedRawFromBase64(accountDataBase64) {
  const account = Buffer.from(accountDataBase64, 'base64');
  if (account.length < TOTAL_AGI_BURNED_OFFSET + 8) {
    throw new Error('MoltLab reward state account is too short');
  }
  return account.readBigUInt64LE(TOTAL_AGI_BURNED_OFFSET);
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
        method: 'getAccountInfo',
        params: [MOLTLAB_REWARD_STATE, { encoding: 'base64', commitment: 'confirmed' }],
      }),
    });
    if (!rpcResponse.ok) throw new Error(`X1 RPC HTTP ${rpcResponse.status}`);
    const rpc = await rpcResponse.json();
    if (rpc.error) throw new Error(rpc.error.message || 'X1 RPC error');
    const value = rpc?.result?.value;
    const accountData = value?.data?.[0];
    if (!accountData) throw new Error('Missing MoltLab reward state account');
    if (value.owner !== MOLTLAB_REWARD_PROGRAM) throw new Error('Unexpected MoltLab reward state owner');

    const burned = decimalFromRaw(programBurnedRawFromBase64(accountData));
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=60');
    return res.status(200).json({
      burned,
      burnedFloor: Number(burned.split('.')[0]),
      mint: AGI_MINT,
      program: MOLTLAB_REWARD_PROGRAM,
      state: MOLTLAB_REWARD_STATE,
      network: 'X1 Mainnet',
      source: 'moltlab-reward-program-state',
      scope: 'moltlab-games-only',
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'Unable to read MoltLab game AGI burns', detail: error?.message || String(error) });
  }
}

module.exports = handler;
module.exports.MOLTLAB_REWARD_PROGRAM = MOLTLAB_REWARD_PROGRAM;
module.exports.MOLTLAB_REWARD_STATE = MOLTLAB_REWARD_STATE;
module.exports.TOTAL_AGI_BURNED_OFFSET = TOTAL_AGI_BURNED_OFFSET;
module.exports.programBurnedRawFromBase64 = programBurnedRawFromBase64;
module.exports.decimalFromRaw = decimalFromRaw;
