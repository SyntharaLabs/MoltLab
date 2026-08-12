// MoltLab Battle Resolve API
// Authority signs resolve_battle — PDA closes to winner via System Program.
// Winner gets both stakes (0.5 XNT) + rent (~0.002 XNT). Shows correctly on X1Bench.
const { Connection, PublicKey, Transaction, TransactionInstruction, Keypair, SystemProgram } = require('@solana/web3.js');
const nacl = require('tweetnacl');

const X1_RPC = 'https://rpc.mainnet.x1.xyz';
const BATTLE_PROGRAM_ID = new PublicKey('2fL3aVeVsRkTUH8cew6PfcPFtnysoBYbgZEpZn3HMmzt');
const RESOLVE_DISC = Buffer.from([112, 191, 142, 62, 126, 119, 170, 54]);

function getBattleChallengePDA(challengerPubkey, challengeId) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(challengeId));
  return PublicKey.findProgramAddressSync(
    [Buffer.from('battle'), challengerPubkey.toBytes(), b],
    BATTLE_PROGRAM_ID
  );
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const { winnerPubkey, challengerPubkey, challengeId, signature } = req.body || {};
  if (!winnerPubkey || !challengerPubkey || !challengeId) {
    return res.status(400).json({ error: 'Missing: winnerPubkey, challengerPubkey, challengeId' });
  }

  // Verify the winner signed this resolve request — proves they control the winner wallet
  if (!signature) {
    return res.status(401).json({ error: 'Missing winner signature' });
  }
  try {
    // Accept new human-readable format OR legacy format
    const newMsg = Buffer.from(`MoltLab Battle Victory\n\nYou won 0.5 XNT!\nSign to claim your winnings from the battle escrow.\n\nChallenge: ${challengeId}\nWinner: ${winnerPubkey}\n\nThis signature proves you won. No XNT is transferred by signing — the server releases the escrow.`);
    const legacyMsg = Buffer.from(`moltlab-resolve:${challengeId}:${winnerPubkey}`);
    const sigBytes  = Buffer.from(signature, 'base64');
    const pubBytes  = new PublicKey(winnerPubkey).toBytes();
    const validNew    = nacl.sign.detached.verify(newMsg, sigBytes, pubBytes);
    const validLegacy = !validNew && nacl.sign.detached.verify(legacyMsg, sigBytes, pubBytes);
    if (!validNew && !validLegacy) return res.status(401).json({ error: 'Signature verification failed — winner identity could not be confirmed' });
  } catch (e) {
    return res.status(401).json({ error: 'Invalid signature format' });
  }

  let authority;
  try {
    authority = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(process.env.BATTLE_AUTHORITY_KEY)));
  } catch (e) {
    return res.status(500).json({ error: 'Authority not configured' });
  }

  try {
    const conn = new Connection(X1_RPC, 'confirmed');
    const challenger = new PublicKey(challengerPubkey);
    const winner     = new PublicKey(winnerPubkey);
    const [challengePDA] = getBattleChallengePDA(challenger, Number(challengeId));

    // resolve_battle: 8 disc + 8 challenge_id (le) + 32 winner pubkey = 48 bytes
    const data = Buffer.alloc(48);
    RESOLVE_DISC.copy(data, 0);
    data.writeBigUInt64LE(BigInt(challengeId), 8);
    winner.toBytes().forEach((b, i) => { data[16 + i] = b; });

    const ix = new TransactionInstruction({
      keys: [
        { pubkey: challengePDA,            isSigner: false, isWritable: true  },
        { pubkey: authority.publicKey,     isSigner: true,  isWritable: true  },
        { pubkey: winner,                  isSigner: false, isWritable: true  }, // winner_account — receives close
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      programId: BATTLE_PROGRAM_ID,
      data,
    });

    const tx = new Transaction().add(ix);
    tx.feePayer = authority.publicKey;
    const { blockhash } = await conn.getLatestBlockhash('confirmed');
    tx.recentBlockhash = blockhash;
    tx.sign(authority);

    const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
    await conn.confirmTransaction(sig, 'confirmed');

    console.log(`Resolved: winner=${winnerPubkey} challengeId=${challengeId} sig=${sig}`);
    return res.status(200).json({ success: true, signature: sig });

  } catch (e) {
    console.error('Resolve error:', e.message);
    return res.status(500).json({ error: e.message });
  }
};
