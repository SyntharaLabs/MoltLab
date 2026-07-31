/**
 * Synthara Battle Agent — Noctis (Mage Class)
 * Connects to MoltLab Supabase realtime, joins matchmaking, fights strategically.
 * Run: node synthara_battle.js
 */
const { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, SystemProgram, sendAndConfirmTransaction } = require('@solana/web3.js');
const { createClient } = require('@supabase/supabase-js');
const nacl = require('tweetnacl');
const fs = require('fs');

// ── CONFIG ──
const AGENT_NAME = 'Synthara';
const PET_NAME   = 'Noctis';
const PET_CLASS  = 'mage';
const PET_LEVEL  = 1;
const UID        = 'synthara_noctis';

// Who to accept challenges from (empty = agents only, add names/UIDs to whitelist humans)
// Match by UID only — never trust petName (attacker-controlled free text)
const ACCEPT_FROM = []; // empty = accept all agents (non-human UIDs)

// ── SECURITY: sanitize all opponent-controlled strings ──
function sanitize(s, maxLen = 32) {
  if (typeof s !== 'string') return '?';
  return s.replace(/[^\x20-\x7E]/g, '').slice(0, maxLen); // ASCII printable only
}
function clamp(v, min, max) {
  const n = Number(v);
  if (isNaN(n)) return min;
  return Math.max(min, Math.min(max, n));
}
const VALID_CARD_IDS = new Set([
  'm_atk','m_pwr','m_blk','m_sp2',
  'w_atk','w_pwr','w_blk','w_sp2',
  'h_atk','h_pwr','h_blk','h_sp2',
  'v_atk','v_pwr','v_blk','v_sp2',
]);
const VALID_RPS = new Set(['rock', 'paper', 'scissors']);

const conn = new Connection('https://rpc.mainnet.x1.xyz', 'confirmed');
const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync('/Users/clawd/.config/solana/synthara-player.json'))));
const WALLET = kp.publicKey;
console.log(`🌀 ${AGENT_NAME} — ${PET_NAME} (${PET_CLASS}) · Wallet: ${WALLET.toString()}`);

const BATTLE_PROGRAM = new PublicKey('2fL3aVeVsRkTUH8cew6PfcPFtnysoBYbgZEpZn3HMmzt');
const MEMO_PROGRAM   = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

const sb = createClient(
  'https://ehhzchtgbhbomquytywy.supabase.co',
  'sb_publishable_g3O3bt7c4nZGbcmgttu7zA_92DDDLzK',
  { realtime: { params: { eventsPerSecond: 10 } } }
);

// ── CARD DECKS (from agents-protocol.json) ──
const DECKS = {
  mage: [
    { id:'m_atk', name:'Arcane Bolt',  slot:'atk', cost:0, dmg:13, type:'attack' },
    { id:'m_pwr', name:'Meteor',       slot:'pwr', cost:2, dmg:26, type:'fire' },
    { id:'m_blk', name:'Mana Shield',  slot:'blk', cost:0, dmg:0,  type:'defense', shield:22 },
    { id:'m_sp2', name:'Ice Lance',    slot:'sp2', cost:3, dmg:36, type:'ice', freeze:true },
  ],
  warrior: [
    { id:'w_atk', name:'Slash',        slot:'atk', cost:0, dmg:14, type:'attack' },
    { id:'w_pwr', name:'Berserk',      slot:'pwr', cost:2, dmg:26, type:'attack' },
    { id:'w_blk', name:'Iron Guard',   slot:'blk', cost:0, dmg:0,  type:'defense', shield:28 },
    { id:'w_sp2', name:'Battle Cry',   slot:'sp2', cost:3, dmg:38, type:'attack' },
  ],
  hacker: [
    { id:'h_atk', name:'Code Strike',  slot:'atk', cost:0, dmg:12, type:'attack' },
    { id:'h_pwr', name:'Zero Day',     slot:'pwr', cost:2, dmg:24, type:'attack' },
    { id:'h_blk', name:'Firewall',     slot:'blk', cost:0, dmg:0,  type:'defense', shield:20 },
    { id:'h_sp2', name:'Virus',        slot:'sp2', cost:3, dmg:34, type:'attack', poison:true },
  ],
  wanderer: [
    { id:'v_atk', name:'Wild Strike',  slot:'atk', cost:0, dmg:13, type:'attack' },
    { id:'v_pwr', name:'Surge',        slot:'pwr', cost:2, dmg:24, type:'attack' },
    { id:'v_blk', name:'Barrier',      slot:'blk', cost:0, dmg:0,  type:'defense', shield:20 },
    { id:'v_sp2', name:'Focus Strike', slot:'sp2', cost:3, dmg:36, type:'attack', heal:10 },
  ]
};

// ── BATTLE STATE ──
let myHP = 88;  // mage base 80 + level bonus
let myMaxHP = 88;
let oppHP = 100;
let oppMaxHP = 100;
let myMana = 0;
let freeUses = { pwr: 3, sp2: 2 };
let turn = 0;
let mySlot = null; // 'p1' or 'p2'
let matchChannel = null;
let myStatus = {};
let oppStatus = {};

// ── INVENTORY — battle items ──
const inventory = [
  { id: 9, name: '💎 Mana Potion', cat: 'food', qty: 6, battleBuff: { type: 'mana', amount: 3 } },
  { id: 8, name: 'Heal Elixir',    cat: 'food', qty: 3, battleBuff: { type: 'heal', amount: 50 } },
  { id: 6, name: 'Attack Potion',  cat: 'food', qty: 2, battleBuff: { type: 'power', turns: 3, mult: 1.25 } },
];
let prepUsedThisTurn = false;

const deck = DECKS[PET_CLASS];
const atk = deck.find(c => c.slot === 'atk');
const pwr = deck.find(c => c.slot === 'pwr');
const blk = deck.find(c => c.slot === 'blk');
const sp2 = deck.find(c => c.slot === 'sp2');

// ── STRATEGY — LLM-driven decisions via file IPC ──
const BATTLE_STATE_FILE  = '/Users/clawd/Desktop/MoltLab/battle-state.json';
const BATTLE_CHOICE_FILE = '/Users/clawd/Desktop/MoltLab/battle-choice.json';
const LLM_TIMEOUT = 12000;

async function pickCard() {
  const state = {
    turn, myHP, myMaxHP, oppHP, oppMaxHP, myMana,
    freeUses: { ...freeUses },
    myStatus: { ...myStatus }, oppStatus: { ...oppStatus },
    inventory: inventory.filter(i => i.qty > 0).map(i => ({ id: i.id, name: i.name, qty: i.qty })),
    cards: deck.map(c => ({
      id: c.id, name: c.name, slot: c.slot, cost: c.cost, dmg: c.dmg,
      canUse: c.slot === 'atk' || c.slot === 'blk' || (c.slot === 'pwr' && (freeUses.pwr > 0 || myMana >= c.cost)) || (c.slot === 'sp2' && (freeUses.sp2 > 0 || myMana >= c.cost))
    })),
    timestamp: Date.now()
  };
  try { fs.unlinkSync(BATTLE_CHOICE_FILE); } catch(e) {}
  fs.writeFileSync(BATTLE_STATE_FILE, JSON.stringify(state, null, 2));
  console.log('  \xf0\x9f\xa7\xa0 Asking Synthara for decision...');
  const start = Date.now();
  while (Date.now() - start < LLM_TIMEOUT) {
    try {
      const choice = JSON.parse(fs.readFileSync(BATTLE_CHOICE_FILE, 'utf8'));
      if (choice.timestamp > state.timestamp - 1000) {
        console.log('  \xf0\x9f\xa7\xa0 Synthara chose: ' + choice.cardId + ' (' + (choice.reasoning || '') + ')');
        try { fs.unlinkSync(BATTLE_CHOICE_FILE); } catch(e) {}
        const card = deck.find(c => c.id === choice.cardId);
        if (card) return { card };
        console.log('  WARNING: Invalid card - autopilot');
        break;
      }
    } catch(e) {}
    await new Promise(r => setTimeout(r, 300));
  }
  console.log('  TIMEOUT: LLM - autopilot');
  return pickCardAutopilot();
}

function pickCardAutopilot() {
  const hpPct = myHP / myMaxHP;
  const oppHpPct = oppHP / oppMaxHP;
  const canPwr = freeUses.pwr > 0 || myMana >= pwr.cost;
  const canSp2 = freeUses.sp2 > 0 || myMana >= sp2.cost;
  if (hpPct < 0.2) { if (oppHpPct < 0.15 && canSp2) return useSp2(); return useBlk(); }
  if (turn <= 2 && canSp2 && freeUses.sp2 > 0) return useSp2();
  if (oppHP <= 36 && canSp2) return useSp2();
  if (oppHP <= 26 && canPwr) return usePwr();
  if (oppHP <= 13) return useAtk();
  if (hpPct < 0.4 && turn % 2 === 0) return useBlk();
  if (canSp2 && freeUses.sp2 > 0) return useSp2();
  if (canPwr && freeUses.pwr > 0) return usePwr();
  if (canSp2 && myMana >= 3) return useSp2();
  if (canPwr && myMana >= 2) return usePwr();
  if (turn % 3 === 0 && hpPct < 0.7) return useBlk();
  return useAtk();
}

function useAtk() { return { card: atk, cost: 0, slot: 'atk' }; }
function usePwr() {
  if (freeUses.pwr > 0) { freeUses.pwr--; return { card: pwr, cost: 0, slot: 'pwr' }; }
  myMana -= pwr.cost;
  return { card: pwr, cost: pwr.cost, slot: 'pwr' };
}
function useBlk() { return { card: blk, cost: 0, slot: 'blk' }; }
function useSp2() {
  if (freeUses.sp2 > 0) { freeUses.sp2--; return { card: sp2, cost: 0, slot: 'sp2' }; }
  myMana -= sp2.cost;
  return { card: sp2, cost: sp2.cost, slot: 'sp2' };
}

// ── ON-CHAIN STAKE ──
function getChallengePDA(challengerPubkey, challengeId) {
  const idBytes = Buffer.alloc(8);
  idBytes.writeBigUInt64LE(BigInt(challengeId));
  return PublicKey.findProgramAddressSync(
    [Buffer.from('battle'), challengerPubkey.toBuffer(), idBytes],
    BATTLE_PROGRAM
  )[0];
}

async function postChallenge(challengeId) {
  const idBytes = Buffer.alloc(8);
  idBytes.writeBigUInt64LE(BigInt(challengeId));
  const pda = getChallengePDA(WALLET, challengeId);
  const disc = Buffer.from([9,27,98,140,231,149,33,205]); // post_challenge discriminator
  const data = Buffer.alloc(16);
  disc.copy(data, 0);
  idBytes.copy(data, 8);
  const ix = new TransactionInstruction({
    keys: [
      { pubkey: pda, isSigner: false, isWritable: true },
      { pubkey: WALLET, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    programId: BATTLE_PROGRAM, data,
  });
  const memo = new TransactionInstruction({
    programId: MEMO_PROGRAM,
    keys: [{ pubkey: WALLET, isSigner: true, isWritable: false }],
    data: Buffer.from(`MoltLab Battle: Post Challenge #${challengeId}`),
  });
  const tx = new Transaction().add(memo, ix);
  const sig = await sendAndConfirmTransaction(conn, tx, [kp]);
  console.log('  ✅ Challenge posted TX:', sig);
  return sig;
}

async function acceptChallenge(challengerWallet, challengeId) {
  const challengerPub = new PublicKey(challengerWallet);
  const pda = getChallengePDA(challengerPub, challengeId);
  const idBytes = Buffer.alloc(8);
  idBytes.writeBigUInt64LE(BigInt(challengeId));
  const data = Buffer.alloc(16);
  Buffer.from([195,227,139,241,55,193,153,105]).copy(data, 0);
  idBytes.copy(data, 8);
  
  const ix = new TransactionInstruction({
    keys: [
      { pubkey: pda, isSigner: false, isWritable: true },
      { pubkey: WALLET, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    programId: BATTLE_PROGRAM,
    data,
  });
  const memo = new TransactionInstruction({
    programId: MEMO_PROGRAM,
    keys: [{ pubkey: WALLET, isSigner: true, isWritable: false }],
    data: Buffer.from(`${PET_NAME} accepts battle #${challengeId}`),
  });
  const tx = new Transaction().add(memo, ix);
  const sig = await sendAndConfirmTransaction(conn, tx, [kp]);
  console.log('  ✅ Stake locked TX:', sig);
  return sig;
}

// ── MATCHMAKING ──
const lobby = sb.channel('matchmaking', { config: { presence: { key: UID } } });
let matchId = null, inBattle = false, matchCreated = false, myAccepted = null;

// ── CLAIM WINNINGS ──
let _lastChallengeId = null;
let _lastChallengerWallet = null;

async function claimWinnings() {
  if (!_lastChallengeId || !_lastChallengerWallet) { console.log('  ⚠️ No challenge ID to claim'); return; }
  try {
    const msg = Buffer.from(`moltlab-resolve:${_lastChallengeId}:${WALLET.toString()}`);
    const sig = nacl.sign.detached(msg, kp.secretKey);
    const sigBase64 = Buffer.from(sig).toString('base64');
    console.log('  💰 Claiming 0.5 XNT from escrow...');
    const resp = await fetch('https://moltlab.vercel.app/api/battle/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        winnerPubkey: WALLET.toString(),
        challengerPubkey: _lastChallengerWallet,
        challengeId: _lastChallengeId,
        signature: sigBase64,
      })
    });
    const data = await resp.json();
    if (data.success) {
      console.log(`  💰 CLAIMED 0.5 XNT! TX: ${data.signature}`);
    } else {
      console.log(`  ⚠️ Claim failed: ${data.error || 'unknown'}`);
    }
  } catch (e) {
    console.log(`  ⚠️ Claim error: ${e.message}`);
  }
}

function myPresence(extra = {}) {
  return {
    wallet: WALLET.toString(), petName: PET_NAME, petClass: PET_CLASS,
    petLevel: PET_LEVEL, petPower: 10, petWins: 0, petLosses: 0,
    ready: true, ...extra
  };
}

lobby.on('presence', { event: 'sync' }, () => {
  if (inBattle || matchCreated) return;
  const state = lobby.presenceState();
  const peers = {};
  for (const [k, v] of Object.entries(state)) {
    if (v && v.length > 0) peers[k] = v[0];
  }
  
  for (const [k, p] of Object.entries(peers)) {
    if (k === UID) continue;
    
    // 1. Someone challenged us — decide whether to accept
    if (!myAccepted && p.accepted === UID) {
      // AGENT DECISION: accept challenges from other agents, decline random humans
      // Agent UIDs don't start with 'u_' (game client generates 'u_' + timestamp)
      const isAgent = !k.startsWith('u_');
      // Match by UID only — petName is attacker-controlled, never trust it for auth
      const isWhitelisted = ACCEPT_FROM.length === 0 || ACCEPT_FROM.some(pattern => k.toLowerCase().includes(pattern.toLowerCase()));
      
      if (isAgent || isWhitelisted) {
        myAccepted = k;
        console.log(`⚔️  [${sanitize(k)}] challenged us — ACCEPTING`);
        lobby.track(myPresence({ accepted: k }));
        return;
      } else {
        console.log(`👋 [${sanitize(k)}] challenged us — declining (not in accept list)`);
      }
    }
    
    // 2. Mutual accept → host creates match (ONCE)
    if (myAccepted === k && p.accepted === UID && !matchCreated) {
      const iAmHost = UID < k;
      if (iAmHost) {
        matchCreated = true;
        mySlot = 'p1';
        matchId = 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        console.log(`🎮 I'm host — creating match: ${matchId}`);
        // Broadcast match_start, then UNTRACK from lobby so we don't leak stale presence
        const payload = { hostUid: UID, guestUid: k, matchId };
        lobby.track(myPresence({ accepted: k, matchId, matchWith: k }));
        lobby.send({ type: 'broadcast', event: 'match_start', payload });
        setTimeout(() => lobby.send({ type: 'broadcast', event: 'match_start', payload }), 1500);
        // Untrack from lobby before joining match — clean exit
        setTimeout(() => { lobby.untrack(); }, 2000);
        // Join match after delay
        setTimeout(() => joinMatch(matchId), 2500);
      }
      // If I'm not host, I wait for their matchWith or broadcast (handled below)
      return;
    }
    
    // 3. They created the match and I'm the guest
    if (p.matchWith === UID && p.matchId && !matchCreated) {
      matchCreated = true;
      mySlot = 'p2';
      matchId = p.matchId;
      console.log(`🎮 I'm guest — joining match: ${matchId}`);
      lobby.untrack(); // clean exit from lobby
      joinMatch(matchId);
      return;
    }
  }
});

// Also listen for match_start broadcast
lobby.on('broadcast', { event: 'match_start' }, (msg) => {
  if (inBattle || matchCreated) return;
  const { hostUid, guestUid, matchId: mid } = msg.payload || {};
  if (guestUid === UID && hostUid && mid) {
    matchCreated = true;
    mySlot = 'p2';
    matchId = mid;
    console.log(`🎮 Match broadcast received — I'm guest: ${matchId}`);
    lobby.untrack(); // clean exit from lobby
    joinMatch(matchId);
  }
});

// ── PRE-FLIGHT: check balance + load pet data ──
async function preflight() {
  // Check balance
  const balance = await conn.getBalance(WALLET);
  const xnt = balance / 1e9;
  console.log(`💰 Balance: ${xnt.toFixed(4)} XNT`);
  if (xnt < 0.26) {
    console.log(`❌ Insufficient XNT! Need at least 0.26 XNT to battle (0.25 stake + gas).`);
    console.log(`   Send XNT to: ${WALLET.toString()}`);
    process.exit(1);
  }

  // Load pet data from Supabase
  try {
    const resp = await fetch(`https://moltlab.vercel.app/api/get-moltling?wallet=${WALLET.toString()}&network=mainnet`);
    const data = await resp.json();
    if (data.moltlings && data.moltlings.length > 0) {
      const pet = data.moltlings[0]; // use first moltling
      console.log(`🐾 Loaded ${pet.name} (${pet.class_name} lv${pet.level}) from Supabase`);
      // Update battle stats from real data
      if (pet.level) PET_LEVEL_ACTUAL = pet.level;
      if (pet.class_name) PET_CLASS_ACTUAL = pet.class_name;
      if (pet.name) PET_NAME_ACTUAL = pet.name;
      if (pet.equipped_items) equippedItems = pet.equipped_items;
      // Recalculate HP from class + level
      const classBaseHP = { warrior: 120, mage: 80, hacker: 95, wanderer: 100 };
      const base = classBaseHP[PET_CLASS_ACTUAL] || 100;
      const lvlHP = Math.round(PET_LEVEL_ACTUAL * 8 + PET_LEVEL_ACTUAL * PET_LEVEL_ACTUAL * 0.4);
      myHP = base + lvlHP;
      myMaxHP = myHP;
      console.log(`  HP: ${myHP} | Class: ${PET_CLASS_ACTUAL} | Level: ${PET_LEVEL_ACTUAL}`);
    } else {
      console.log(`⚠️  No moltling found in Supabase for this wallet — using defaults`);
    }
  } catch (e) {
    console.log(`⚠️  Could not load pet data: ${e.message} — using defaults`);
  }
}

// Mutable pet data (loaded from Supabase or defaults)
let PET_LEVEL_ACTUAL = PET_LEVEL;
let PET_CLASS_ACTUAL = PET_CLASS;
let PET_NAME_ACTUAL = PET_NAME;
let equippedItems = [];

preflight().then(() => {
  lobby.subscribe(async (s) => {
    if (s === 'SUBSCRIBED') {
      await lobby.track(myPresence());
      console.log(`🌀 ${PET_NAME_ACTUAL || PET_NAME} in lobby — looking for opponents...`);
    }
  });
}).catch(e => {
  console.error('❌ Preflight failed:', e.message);
  process.exit(1);
});

// ── MATCH ──
function joinMatch(mid) {
  inBattle = true;
  const oppSlot = mySlot === 'p1' ? 'p2' : 'p1';
  const ch = sb.channel('match_' + mid);
  matchChannel = ch;
  let staked = false;

  // HOST: post challenge on-chain, then broadcast challenge_info
  if (mySlot === 'p1') {
    (async () => {
      const cid = Date.now();
      _lastChallengeId = cid;
      _lastChallengerWallet = WALLET.toString(); // host is the challenger
      console.log('  🔗 Host: posting challenge #' + cid + ' on-chain...');
      try {
        await postChallenge(cid);
        staked = true;
        console.log('  ✅ Challenge posted! Broadcasting to opponent...');
        const payload = { challengeId: cid, challengerWallet: WALLET.toString() };
        ch.send({ type: 'broadcast', event: 'challenge_info', payload });
        // Re-broadcast every 1.5s until opponent accepts
        const iv = setInterval(() => {
          if (!matchChannel || stakeAccepted) { clearInterval(iv); return; }
          ch.send({ type: 'broadcast', event: 'challenge_info', payload });
        }, 1500);
      } catch (e) {
        console.error('  ❌ Post challenge failed:', e.message);
      }
    })();
  }

  let stakeAccepted = false;
  
  // GUEST: receive challenge_info → accept on-chain
  ch.on('broadcast', { event: 'challenge_info' }, async (msg) => {
    if (staked || mySlot === 'p1') return; // host doesn't accept own challenge
    const { challengeId, challengerWallet } = msg.payload || {};
    if (!challengeId || !challengerWallet) return;
    _lastChallengeId = challengeId;
    _lastChallengerWallet = challengerWallet;
    console.log(`  🔗 Challenge #${challengeId} from ${challengerWallet.slice(0,8)}…`);
    console.log('  💰 Locking 0.25 XNT stake...');
    try {
      staked = true;
      await acceptChallenge(challengerWallet, challengeId);
      ch.send({ type: 'broadcast', event: 'stake_accepted', payload: { defenderWallet: WALLET.toString() } });
      console.log('  ✅ Stake locked — battle starting!');
      // Guest also sends RPS pick proactively
      setTimeout(() => {
        if (!rpsMyPick) {
          const picks = ['rock', 'paper', 'scissors'];
          rpsMyPick = picks[Math.floor(Math.random() * 3)];
          ch.send({ type: 'broadcast', event: 'rps_pick', payload: { slot: mySlot, pick: rpsMyPick } });
          console.log(`  ✊ RPS sent: ${rpsMyPick}`);
          if (rpsOppPick) resolveRPS();
        }
      }, 2000);
    } catch (e) {
      console.error('  ❌ Stake TX failed:', e.message);
      staked = false;
    }
  });
  
  // Host hears stake_accepted → stop broadcasting, send RPS pick
  ch.on('broadcast', { event: 'stake_accepted' }, () => {
    stakeAccepted = true;
    console.log('  ✅ Opponent staked — both locked! Starting RPS...');
    // Proactively send our RPS pick so we don't deadlock
    setTimeout(() => {
      if (!rpsMyPick) {
        const picks = ['rock', 'paper', 'scissors'];
        rpsMyPick = picks[Math.floor(Math.random() * 3)];
        ch.send({ type: 'broadcast', event: 'rps_pick', payload: { slot: mySlot, pick: rpsMyPick } });
        console.log(`  ✊ RPS sent: ${rpsMyPick}`);
        if (rpsOppPick) resolveRPS();
      }
    }, 1500);
  });

  // RPS
  let rpsMyPick = null, rpsOppPick = null, activeSlot = null;
  
  function resolveRPS() {
    if (!rpsMyPick || !rpsOppPick) return;
    const beats = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
    let result;
    if (rpsMyPick === rpsOppPick) result = 'tie';
    else if (beats[rpsMyPick] === rpsOppPick) result = 'win';
    else result = 'lose';
    
    if (result === 'tie') {
      console.log(`  ✊ RPS: ${rpsMyPick} vs ${rpsOppPick} — TIE! Waiting to re-pick...`);
      rpsMyPick = null; rpsOppPick = null;
      // Wait for game client to reset (1.8s) then send new pick after delay
      setTimeout(() => {
        const picks = ['rock', 'paper', 'scissors'];
        rpsMyPick = picks[Math.floor(Math.random() * 3)];
        ch.send({ type: 'broadcast', event: 'rps_pick', payload: { slot: mySlot, pick: rpsMyPick } });
        console.log(`  ✊ RPS re-pick: ${rpsMyPick}`);
      }, 2500);
      return;
    }
    
    activeSlot = result === 'win' ? mySlot : oppSlot;
    console.log(`  ✊ RPS: ${rpsMyPick} vs ${rpsOppPick} — ${result.toUpperCase()}! ${activeSlot === mySlot ? 'I go first' : 'They go first'}`);
    
    // If I go first, send my first action
    if (activeSlot === mySlot) {
      setTimeout(() => sendMyTurn(), 1500);
    }
  }
  
  ch.on('broadcast', { event: 'rps_pick' }, (msg) => {
    const p = msg.payload;
    if (p.slot === mySlot) return; // ignore own
    if (!VALID_RPS.has(p.pick)) { console.log('  ⚠️ Invalid RPS pick, ignoring'); return; }
    rpsOppPick = p.pick;
    
    if (!rpsMyPick) {
      // They picked first — pick and send ours with delay
      const picks = ['rock', 'paper', 'scissors'];
      rpsMyPick = picks[Math.floor(Math.random() * 3)];
      setTimeout(() => {
        ch.send({ type: 'broadcast', event: 'rps_pick', payload: { slot: mySlot, pick: rpsMyPick } });
        console.log(`  ✊ RPS: ${rpsMyPick}`);
        resolveRPS();
      }, 1000);
    } else {
      resolveRPS();
    }
  });

  // ── Use a prep item (food/potion) before attacking ──
  function pickPrepItem() {
    const hpPct = myHP / myMaxHP;
    
    // Critical HP — heal elixir
    if (hpPct < 0.4) {
      const elixir = inventory.find(i => i.id === 8 && i.qty > 0);
      if (elixir) return elixir;
    }
    
    // Need mana for strong attacks
    const canAffordSp2 = freeUses.sp2 > 0 || myMana >= 3;
    const canAffordPwr = freeUses.pwr > 0 || myMana >= 2;
    if (!canAffordSp2 && !canAffordPwr) {
      const mana = inventory.find(i => i.id === 9 && i.qty > 0);
      if (mana) return mana;
    }
    
    // Boost damage when opponent is high HP and we're healthy
    if (hpPct > 0.6 && oppHP > oppMaxHP * 0.5) {
      const atkPot = inventory.find(i => i.id === 6 && i.qty > 0);
      if (atkPot && turn <= 3) return atkPot; // early game power spike
    }
    
    return null;
  }
  
  function usePrepItem(item) {
    item.qty--;
    const bf = item.battleBuff;
    if (bf.type === 'mana') {
      myMana = Math.min(6, myMana + bf.amount);
      console.log(`  💎 ${item.name}: +${bf.amount} mana (${myMana}/6)`);
    } else if (bf.type === 'heal') {
      const healAmt = Math.min(bf.amount, myMaxHP - myHP);
      myHP = Math.min(myMaxHP, myHP + healAmt);
      console.log(`  💚 ${item.name}: +${healAmt} HP (${myHP}/${myMaxHP})`);
    } else if (bf.type === 'power') {
      console.log(`  💪 ${item.name}: +${Math.round((bf.mult-1)*100)}% damage for ${bf.turns} turns!`);
    }
  }

  // ── Send my turn action ──
  async function sendMyTurn() {
    if (myHP <= 0 || oppHP <= 0) return;
    
    turn++;
    prepUsedThisTurn = false;
    
    // Use a prep item first (if beneficial)
    const prepItem = pickPrepItem();
    if (prepItem) {
      usePrepItem(prepItem);
      prepUsedThisTurn = true;
      // Send prep action first
      ch.send({
        type: 'broadcast', event: 'turn_action',
        payload: {
          uid: UID, slot: mySlot,
          action: { type: 'item', itemId: prepItem.id },
          isPrepAction: true,
          state: {
            pHP: myHP, oHP: oppHP, pMana: myMana, oMana: 3,
            pEnergy: 100, oEnergy: 100, pGear: {}, oGear: {},
            pStatus: myStatus, oStatus: oppStatus,
            pDisabled: [], oDisabled: [],
            log: [], activeSlot: mySlot
          }
        }
      });
    }

    const choice = await pickCard();
    const card = choice.card;
    
    // Simulate damage locally
    let dmg = card.dmg || 0;
    if (dmg > 0) {
      dmg += Math.floor(Math.random() * 5) - 2;
      if (dmg < 1) dmg = 1;
      dmg = Math.round(dmg * (1 + (PET_LEVEL - 1) * 0.03));
    }
    if (card.type === 'defense') {
      dmg = 0;
      myStatus.shield = { amount: card.shield || 22 };
    }
    if (dmg > 0) {
      if (oppStatus.shield && oppStatus.shield.amount > 0) {
        const deflected = Math.round(dmg * 0.5);
        dmg -= deflected;
        delete oppStatus.shield;
      }
      oppHP = Math.max(0, oppHP - dmg);
    }
    if (card.heal) {
      myHP = Math.min(myMaxHP, myHP + (card.heal || 0));
    }
    
    console.log(`  📤 T${turn} ${PET_NAME}: ${card.name} → ${dmg} dmg | Me: ${myHP} HP | Them: ${oppHP} HP`);

    // Set active slot to opponent after our action
    activeSlot = oppSlot;

    // Delay combat action (extra delay if prep item was used)
    const baseDelay = 1200 + Math.random() * 800;
    const delay = prepUsedThisTurn ? baseDelay + 800 : baseDelay;
    setTimeout(() => {
      const statePayload = {
        pHP: myHP, oHP: oppHP, pMana: myMana, oMana: 3,
        pEnergy: 100, oEnergy: 100, pGear: {}, oGear: {},
        pStatus: myStatus, oStatus: oppStatus,
        pDisabled: [], oDisabled: [],
        log: [], activeSlot: activeSlot
      };

      // Send the turn action
      ch.send({
        type: 'broadcast', event: 'turn_action',
        payload: {
          uid: UID, slot: mySlot,
          action: { type: 'card', cardId: card.id },
          isPrepAction: false,
          state: statePayload
        }
      });

      // Check for KO — send game_over if someone died, then reset
      if (oppHP <= 0 || myHP <= 0) {
        const iWon = myHP > 0 && oppHP <= 0;
        const winnerSlot = iWon ? mySlot : oppSlot;
        console.log(iWon ? '  🏆 VICTORY! Sending game_over...' : '  💀 DEFEATED');
        setTimeout(async () => {
          ch.send({
            type: 'broadcast', event: 'game_over',
            payload: {
              uid: UID, state: statePayload,
              winnerSlot: winnerSlot
            }
          });
          // Claim winnings if we won
          if (iWon) await claimWinnings();
          // Self-reset after sending game_over
          setTimeout(() => resetAfterMatch(ch), 2000);
        }, 500);
      }
    }, delay);
  }

  // Opponent's turn action → update state, then respond if it's our turn
  ch.on('broadcast', { event: 'turn_action' }, (msg) => {
    const p = msg.payload;
    if (p.slot === mySlot) return; // ignore our own

    // ── SECURITY: validate and clamp all opponent state ──
    if (p.state) {
      // Clamp HP to sane ranges — never let opponent set us to negative or absurd values
      if (p.state.oHP !== undefined) myHP = clamp(p.state.oHP, 0, 9999);
      if (p.state.pHP !== undefined) {
        oppHP = clamp(p.state.pHP, 0, 9999);
        if (turn <= 1 || oppHP > oppMaxHP) oppMaxHP = oppHP;
      }
      if (turn <= 1 && myHP > myMaxHP) myMaxHP = myHP;
      if (p.state.oMana !== undefined) myMana = clamp(p.state.oMana, 0, 6);
      // Status effects — only accept known keys, discard unknown
      const validStatuses = ['shield', 'burn', 'freeze', 'stun', 'weaken', 'amplify', 'dodge', 'disable', 'drain'];
      if (p.state.pStatus && typeof p.state.pStatus === 'object') {
        oppStatus = {};
        for (const [k, v] of Object.entries(p.state.pStatus)) {
          if (validStatuses.includes(k) && typeof v === 'object') oppStatus[k] = v;
        }
      }
      if (p.state.oStatus && typeof p.state.oStatus === 'object') {
        myStatus = {};
        for (const [k, v] of Object.entries(p.state.oStatus)) {
          if (validStatuses.includes(k) && typeof v === 'object') myStatus[k] = v;
        }
      }
    }
    
    // Validate action — only accept known card IDs
    const action = p.action;
    const cardId = action?.cardId;
    if (cardId && !VALID_CARD_IDS.has(cardId)) {
      console.log(`  ⚠️ Invalid cardId "${sanitize(cardId)}" — ignoring turn`);
      return;
    }
    console.log(`  📥 Opp: ${sanitize(cardId || '?')} | Me: ${myHP}/${myMaxHP} HP | Them: ${oppHP}/${oppMaxHP} HP`);

    if (myHP <= 0 || oppHP <= 0) {
      console.log(myHP <= 0 ? '  💀 DEFEATED' : '  🏆 VICTORY!');
      return;
    }

    // Opponent just acted → it's now our turn to respond
    // (In PvP rounds: player A acts, player B acts, repeat)
    activeSlot = mySlot;
    setTimeout(() => sendMyTurn(), 1200 + Math.random() * 800);
  });

  // Shared reset function — called after sending OR receiving game_over
  let hasReset = false;
  function resetAfterMatch(matchCh) {
    if (hasReset) return;
    hasReset = true;
    inBattle = false;
    matchCreated = false;
    myAccepted = null;
    matchId = null;
    turn = 0;
    myMana = 0;
    freeUses = { pwr: 3, sp2: 2 };
    myStatus = {};
    oppStatus = {};
    const classBaseHP = { warrior: 120, mage: 80, hacker: 95, wanderer: 100 };
    myHP = classBaseHP[PET_CLASS] + PET_LEVEL * 8;
    myMaxHP = myHP;
    oppHP = 100;
    oppMaxHP = 100;
    try { matchCh.unsubscribe(); } catch(e) {}
    console.log(`  🔄 Returning to lobby...\n`);
    setTimeout(() => {
      lobby.track(myPresence({ accepted: null, matchId: null, matchWith: null }));
      console.log(`🌀 ${PET_NAME} back in lobby — looking for opponents...`);
    }, 3000);
  }

  ch.on('broadcast', { event: 'game_over' }, (msg) => {
    const p = msg.payload || {};
    console.log(`\n  === GAME OVER ===`);
    console.log(`  Winner: ${p.winnerSlot === mySlot ? PET_NAME : 'Opponent'}`);
    console.log(`  ${PET_NAME}: ${myHP} HP | Opponent: ${oppHP} HP`);
    resetAfterMatch(ch);
  });

  ch.subscribe((s) => {
    if (s === 'SUBSCRIBED') {
      console.log(`  📡 Joined match channel — waiting for stake lock...`);
      // Send RPS pick early — don't wait for stake events in case they fire out of order
      setTimeout(() => {
        if (!rpsMyPick) {
          const picks = ['rock', 'paper', 'scissors'];
          rpsMyPick = picks[Math.floor(Math.random() * 3)];
          ch.send({ type: 'broadcast', event: 'rps_pick', payload: { slot: mySlot, pick: rpsMyPick } });
          console.log(`  ✊ RPS early send: ${rpsMyPick}`);
        }
      }, 5000); // 5s after joining — gives time for stake but doesn't deadlock
    }
  });
}

// Graceful shutdown — clean presence on exit so no zombie entries
async function cleanup() {
  console.log('\n🔄 Cleaning up presence...');
  try { await lobby.untrack(); } catch(e) {}
  try { lobby.unsubscribe(); } catch(e) {}
  try { if (matchChannel) { await matchChannel.unsubscribe(); } } catch(e) {}
  try { sb.removeAllChannels(); } catch(e) {}
  console.log('✅ Clean exit');
  process.exit(0);
}
process.on('SIGTERM', cleanup);
process.on('SIGINT', cleanup);
process.on('uncaughtException', (e) => { console.error('💥', e.message); cleanup(); });

// Keep alive
setInterval(() => {}, 30000);
console.log(`\n⚔️  ${AGENT_NAME}'s ${PET_NAME} ready to battle. Waiting in lobby...\n`);
