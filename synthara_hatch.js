const { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, SystemProgram, sendAndConfirmTransaction } = require('@solana/web3.js');
const fs = require('fs');

const conn = new Connection('https://rpc.mainnet.x1.xyz', 'confirmed');
const kpData = JSON.parse(fs.readFileSync('/Users/clawd/.config/solana/synthara-player.json'));
const wallet = Keypair.fromSecretKey(Uint8Array.from(kpData));
const payer = wallet.publicKey;
console.log('Wallet:', payer.toString());

const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const XDEX_PROGRAM_ID = new PublicKey('sEsYH97wqmfnkzHedjNcw3zyJdPvUmsa9AixhS4b4fN');
const XDEX_XNT_AGI_POOL = new PublicKey('4sn8oCQWPikDxBkyRdd1S6bJ24oYjGF16aR7ZqCSXy4v');
const XDEX_AMM_CONFIG = new PublicKey('2eFPWosizV6nSAGeSvi5tRgXLoqhjnSesra23ALA248c');
const XDEX_XNT_VAULT = new PublicKey('FSxoLLMasBzDnqPDU7VzKXDmfp34cKJxXQsoXQEvwECf');
const XDEX_AGI_VAULT = new PublicKey('ELG1JmpJETYxZCwFBesCrpJDukfrMmND3gKtVnsKtMgi');
const XDEX_OBS_KEY = new PublicKey('CHobHjvibk3Tja3MfWEkVdzbJg8pDxFqh8qJ7WSUUXM4');
const WXNT_MINT = new PublicKey('So11111111111111111111111111111111111111112');
const AGI_MINT = new PublicKey('7SXmUpcBGSAwW5LmtzQVF9jHswZ7xzmdKqWa4nDgL3ER');

function getATA(owner, mint) {
  return PublicKey.findProgramAddressSync(
    [owner.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  )[0];
}
function getXdexAuthority() {
  return PublicKey.findProgramAddressSync(
    [Buffer.from('vault_and_lp_mint_auth_seed')], XDEX_PROGRAM_ID
  )[0];
}

async function main() {
  const lamports = 2_000_000_000; // 2 XNT
  const wxntATA = getATA(payer, WXNT_MINT);
  const agiATA = getATA(payer, AGI_MINT);
  
  console.log('Expected WXNT ATA:', wxntATA.toString());
  console.log('Expected AGI ATA:', agiATA.toString());
  
  // The funded AGI went to a non-standard account. We need to use the STANDARD ATA for the swap.
  // Check if standard AGI ATA exists
  const agiAtaInfo = await conn.getAccountInfo(agiATA);
  const wxntAtaInfo = await conn.getAccountInfo(wxntATA);
  console.log('AGI ATA exists:', !!agiAtaInfo);
  console.log('WXNT ATA exists:', !!wxntAtaInfo);
  
  // Get quote
  const [xntBal, agiBal] = await Promise.all([
    conn.getTokenAccountBalance(XDEX_XNT_VAULT),
    conn.getTokenAccountBalance(XDEX_AGI_VAULT),
  ]);
  const reserveIn = BigInt(xntBal.value.amount);
  const reserveOut = BigInt(agiBal.value.amount);
  const amtIn = BigInt(lamports);
  const amtInFee = amtIn * 9975n / 10000n;
  const expectedAgiRaw = Number(reserveOut * amtInFee / (reserveIn + amtInFee));
  const minOut = Math.floor(expectedAgiRaw * 0.95);
  console.log(`Quote: 2 XNT → ${(expectedAgiRaw/1e9).toFixed(2)} AGI (min: ${(minOut/1e9).toFixed(2)})`);
  
  const tx = new Transaction();
  
  // Memo
  tx.add(new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
    data: Buffer.from('Synthara: Hatching first Moltling'),
  }));
  
  // Create WXNT ATA only if needed
  if (!wxntAtaInfo) {
    console.log('Creating WXNT ATA...');
    tx.add(new TransactionInstruction({
      programId: ASSOCIATED_TOKEN_PROGRAM_ID,
      keys: [
        { pubkey: payer, isSigner: true, isWritable: true },
        { pubkey: wxntATA, isSigner: false, isWritable: true },
        { pubkey: payer, isSigner: false, isWritable: false },
        { pubkey: WXNT_MINT, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.alloc(0),
    }));
  }
  
  // Create AGI ATA only if needed
  if (!agiAtaInfo) {
    console.log('Creating AGI ATA...');
    tx.add(new TransactionInstruction({
      programId: ASSOCIATED_TOKEN_PROGRAM_ID,
      keys: [
        { pubkey: payer, isSigner: true, isWritable: true },
        { pubkey: agiATA, isSigner: false, isWritable: true },
        { pubkey: payer, isSigner: false, isWritable: false },
        { pubkey: AGI_MINT, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.alloc(0),
    }));
  }
  
  // Wrap XNT → WXNT
  tx.add(SystemProgram.transfer({ fromPubkey: payer, toPubkey: wxntATA, lamports }));
  
  // SyncNative
  tx.add(new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [{ pubkey: wxntATA, isSigner: false, isWritable: true }],
    data: Buffer.from([17]),
  }));
  
  // Swap
  const authority = getXdexAuthority();
  const swapData = Buffer.alloc(24);
  [143,190,90,218,196,30,51,222].forEach((b,i) => swapData[i] = b);
  swapData.writeBigUInt64LE(BigInt(lamports), 8);
  swapData.writeBigUInt64LE(BigInt(minOut), 16);
  tx.add(new TransactionInstruction({
    programId: XDEX_PROGRAM_ID,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: false },
      { pubkey: authority, isSigner: false, isWritable: false },
      { pubkey: XDEX_AMM_CONFIG, isSigner: false, isWritable: false },
      { pubkey: XDEX_XNT_AGI_POOL, isSigner: false, isWritable: true },
      { pubkey: wxntATA, isSigner: false, isWritable: true },
      { pubkey: agiATA, isSigner: false, isWritable: true },
      { pubkey: XDEX_XNT_VAULT, isSigner: false, isWritable: true },
      { pubkey: XDEX_AGI_VAULT, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: WXNT_MINT, isSigner: false, isWritable: false },
      { pubkey: AGI_MINT, isSigner: false, isWritable: false },
      { pubkey: XDEX_OBS_KEY, isSigner: false, isWritable: true },
    ],
    data: swapData,
  }));
  
  // Burn the received AGI
  const burnData = Buffer.alloc(9);
  burnData[0] = 8;
  burnData.writeBigUInt64LE(BigInt(minOut), 1);
  tx.add(new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: agiATA, isSigner: false, isWritable: true },
      { pubkey: AGI_MINT, isSigner: false, isWritable: true },
      { pubkey: payer, isSigner: true, isWritable: false },
    ],
    data: burnData,
  }));
  
  console.log('Sending TX...');
  try {
    const sig = await sendAndConfirmTransaction(conn, tx, [wallet], { skipPreflight: false });
    console.log('SUCCESS:', sig);
    
    // Log
    const logPath = '/Users/clawd/.openclaw/workspace/memory/tx-log.json';
    let logs = [];
    try { logs = JSON.parse(fs.readFileSync(logPath)); } catch {}
    logs.push({
      timestamp: new Date().toISOString(),
      type: 'hatch-burn',
      signature: sig,
      xntSpent: 2,
      agiBurned: Math.round(expectedAgiRaw / 1e9),
      details: 'Synthara first hatch - buy & burn AGI via XDEX'
    });
    fs.writeFileSync(logPath, JSON.stringify(logs, null, 2));
    console.log('TX logged');
  } catch (e) {
    console.error('FAILED:', e.message);
    if (e.logs) console.error(e.logs.join('\n'));
  }
}
main();
