const RPC_URL = process.env.X1_RPC || 'https://rpc.mainnet.x1.xyz';
const X1X_MINT = '7z2PRr3SXJsVpvpqSnvMphjbwpWgigFXpXoozqjc3N46';
const MOLTRUNNER_PROGRAM = 'BtEdQBkQQMs1u1wFaMutrzVu54FyQrVWaRf2qpbxWqi4';
const MOLTRUNNER_STATE = '5Har2Phjkr4geSchiQLcMMw7Y913srUwnfN8Ks3v41Sv';
const DECIMALS = 9n;
const SCALE = 10n ** DECIMALS;
const TOTAL_MINTED_OFFSET = 8 + 32 * 3 + 8 * 6;

function decimalFromRaw(rawValue) {
  const raw = BigInt(rawValue);
  const whole = raw / SCALE;
  const fraction = (raw % SCALE).toString().padStart(Number(DECIMALS), '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

function programMintedRawFromBase64(dataBase64) {
  const data = Buffer.from(dataBase64, 'base64');
  if (data.length < TOTAL_MINTED_OFFSET + 8) throw new Error('Unexpected MoltRunner state length');
  return data.readBigUInt64LE(TOTAL_MINTED_OFFSET);
}

function resolveX1xMintedRaw(programMintedRaw, mintSupplyRaw) {
  const hasProgramTotal = typeof programMintedRaw === 'bigint';
  const hasSupply = typeof mintSupplyRaw === 'bigint';
  if (!hasProgramTotal) throw new Error('MoltRunner cumulative minted total unavailable');
  return {
    mintedRaw: programMintedRaw,
    consistent: hasSupply ? programMintedRaw === mintSupplyRaw : null,
  };
}

async function rpc(method, params) {
  const response = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: method, method, params }),
  });
  if (!response.ok) throw new Error(`X1 RPC HTTP ${response.status}`);
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error.message || 'X1 RPC error');
  return payload.result;
}

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const [stateResult, supplyResult] = await Promise.allSettled([
      rpc('getAccountInfo', [MOLTRUNNER_STATE, { commitment: 'confirmed', encoding: 'base64' }]),
      rpc('getTokenSupply', [X1X_MINT, { commitment: 'confirmed' }]),
    ]);

    let programMintedRaw = null;
    if (stateResult.status === 'fulfilled') {
      const account = stateResult.value?.value;
      if (!account || account.owner !== MOLTRUNNER_PROGRAM) throw new Error('Unexpected MoltRunner state owner');
      const encoded = Array.isArray(account.data) ? account.data[0] : account.data;
      programMintedRaw = programMintedRawFromBase64(encoded);
    }

    let mintSupplyRaw = null;
    if (supplyResult.status === 'fulfilled') {
      const value = supplyResult.value?.value;
      if (!value || Number(value.decimals) !== Number(DECIMALS)) throw new Error('Unexpected X1X mint response');
      mintSupplyRaw = BigInt(value.amount);
    }

    const resolved = resolveX1xMintedRaw(programMintedRaw, mintSupplyRaw);
    const minted = decimalFromRaw(resolved.mintedRaw);
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=60');
    return res.status(200).json({
      minted,
      mintedFloor: Number(minted.split('.')[0]),
      currentSupply: mintSupplyRaw === null ? null : decimalFromRaw(mintSupplyRaw),
      consistentWithSupply: resolved.consistent,
      mint: X1X_MINT,
      program: MOLTRUNNER_PROGRAM,
      state: MOLTRUNNER_STATE,
      network: 'X1 Mainnet',
      source: 'moltrunner-program-state',
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'Unable to read X1X minted total', detail: error?.message || String(error) });
  }
}

module.exports = handler;
module.exports.X1X_MINT = X1X_MINT;
module.exports.MOLTRUNNER_PROGRAM = MOLTRUNNER_PROGRAM;
module.exports.MOLTRUNNER_STATE = MOLTRUNNER_STATE;
module.exports.TOTAL_MINTED_OFFSET = TOTAL_MINTED_OFFSET;
module.exports.decimalFromRaw = decimalFromRaw;
module.exports.programMintedRawFromBase64 = programMintedRawFromBase64;
module.exports.resolveX1xMintedRaw = resolveX1xMintedRaw;
