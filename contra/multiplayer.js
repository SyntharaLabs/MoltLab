// ═══════════════════════════════════════════════════
//  MoltGunner Multiplayer — 2-player co-op via Supabase Realtime
//  Uses Broadcast (no DB writes) — just real-time state sync
// ═══════════════════════════════════════════════════

const SUPA_URL = 'https://ehhzchtgbhbomquytywy.supabase.co';
const SUPA_KEY = 'sb_publishable_g3O3bt7c4nZGbcmgttu7zA_92DDDLzK';

let sb = null;
let channel = null;
let mp = null; // exported multiplayer state

// ── Load Supabase client ──
async function loadSupabase() {
  if (sb) return sb;
  // Load Supabase JS from CDN
  if (!window.supabase) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  const create = window.supabase?.createClient || window.supabase?.default?.createClient;
  if (!create) throw new Error('Supabase client not loaded');
  sb = create(SUPA_URL, SUPA_KEY, {
    realtime: { params: { eventsPerSecond: 20 } },
    global: { headers: { 'X-Client-Info': 'moltgunner' } },
  });
  return sb;
}

// ── Generate room code ──
function genRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.random() * chars.length | 0];
  return code;
}

// ── Generate player ID ──
function genPlayerId() {
  return 'p_' + Math.random().toString(36).slice(2, 10);
}

// ═══════════════════════════════════════════════
//  Multiplayer State Object
// ═══════════════════════════════════════════════
export function createMultiplayer() {
  mp = {
    active: false,
    isHost: false,
    roomCode: null,
    playerId: genPlayerId(),
    connected: false,

    // Remote player state (the other player)
    remote: {
      x: 0, y: 0,
      facingRight: true,
      legFrame: 0,
      aimAngle: 0,
      shooting: false,
      muzzleFlash: 0,
      alive: true,
      lives: 3,
      weapon: 'normal',
      color: 0xef233c, // default red — will be overridden
      lastUpdate: 0,
    },

    // Callbacks set by game.js
    onRemoteJoin: null,
    onRemoteLeave: null,
    onRemoteState: null,
    onRemoteBullets: null,
    onHostEnemySync: null,
  };
  return mp;
}

// ═══════════════════════════════════════════════
//  Host: Create Room
// ═══════════════════════════════════════════════
export async function hostRoom(moltlingColor) {
  if (!mp) createMultiplayer();
  await loadSupabase();

  mp.roomCode = genRoomCode();
  mp.isHost = true;
  mp.active = true;
  mp.connected = false;

  const channelName = `gunner_${mp.roomCode}`;
  channel = sb.channel(channelName, {
    config: { broadcast: { self: false } },
  });

  // Listen for guest joining
  channel.on('broadcast', { event: 'join' }, (payload) => {
    console.log('[MP] Guest joined:', payload.payload);
    mp.connected = true;
    mp.remote.color = payload.payload.color || 0x4488ff;
    // Send host ack with our color
    channel.send({ type: 'broadcast', event: 'host_ack', payload: {
      playerId: mp.playerId, color: moltlingColor || 0xef233c,
    }});
    if (mp.onRemoteJoin) mp.onRemoteJoin(payload.payload);
  });

  // Listen for guest state updates
  channel.on('broadcast', { event: 'state' }, (payload) => {
    Object.assign(mp.remote, payload.payload);
    mp.remote.lastUpdate = performance.now();
  });

  // Listen for guest bullets
  channel.on('broadcast', { event: 'bullets' }, (payload) => {
    if (mp.onRemoteBullets) mp.onRemoteBullets(payload.payload);
  });

  // Guest disconnect
  channel.on('broadcast', { event: 'leave' }, () => {
    mp.connected = false;
    mp.remote.alive = false;
    if (mp.onRemoteLeave) mp.onRemoteLeave();
  });

  await channel.subscribe();
  console.log('[MP] Room created:', mp.roomCode);
  return mp.roomCode;
}

// ═══════════════════════════════════════════════
//  Guest: Join Room
// ═══════════════════════════════════════════════
export async function joinRoom(code, moltlingColor) {
  if (!mp) createMultiplayer();
  await loadSupabase();

  mp.roomCode = code.toUpperCase();
  mp.isHost = false;
  mp.active = true;

  const channelName = `gunner_${mp.roomCode}`;
  channel = sb.channel(channelName, {
    config: { broadcast: { self: false } },
  });

  // Listen for host ack
  channel.on('broadcast', { event: 'host_ack' }, (payload) => {
    console.log('[MP] Host acknowledged:', payload.payload);
    mp.connected = true;
    mp.remote.color = payload.payload.color || 0xef233c;
    if (mp.onRemoteJoin) mp.onRemoteJoin(payload.payload);
  });

  // Listen for host state
  channel.on('broadcast', { event: 'state' }, (payload) => {
    Object.assign(mp.remote, payload.payload);
    mp.remote.lastUpdate = performance.now();
  });

  // Listen for host bullets
  channel.on('broadcast', { event: 'bullets' }, (payload) => {
    if (mp.onRemoteBullets) mp.onRemoteBullets(payload.payload);
  });

  // Listen for enemy sync from host
  channel.on('broadcast', { event: 'enemies' }, (payload) => {
    if (mp.onHostEnemySync) mp.onHostEnemySync(payload.payload);
  });

  // Listen for boss sync from host
  channel.on('broadcast', { event: 'boss' }, (payload) => {
    if (mp.onHostEnemySync) mp.onHostEnemySync({ boss: payload.payload });
  });

  // Host disconnect
  channel.on('broadcast', { event: 'leave' }, () => {
    mp.connected = false;
    mp.remote.alive = false;
    if (mp.onRemoteLeave) mp.onRemoteLeave();
  });

  await channel.subscribe();

  // Send join message
  channel.send({ type: 'broadcast', event: 'join', payload: {
    playerId: mp.playerId, color: moltlingColor || 0x4488ff,
  }});

  console.log('[MP] Joined room:', mp.roomCode);
  return mp.roomCode;
}

// ═══════════════════════════════════════════════
//  Send State (throttled to ~15fps)
// ═══════════════════════════════════════════════
let lastStateSend = 0;
const STATE_INTERVAL = 66; // ~15fps

export function sendState(state) {
  if (!mp?.active || !channel || !mp.connected) return;
  const now = performance.now();
  if (now - lastStateSend < STATE_INTERVAL) return;
  lastStateSend = now;

  channel.send({ type: 'broadcast', event: 'state', payload: {
    x: Math.round(state.x),
    y: Math.round(state.y),
    facingRight: state.facingRight,
    legFrame: state.legFrame,
    aimAngle: +(state.aimAngle).toFixed(2),
    shooting: state.shooting,
    muzzleFlash: state.muzzleFlash > 0 ? 0.06 : 0,
    alive: state.alive,
    lives: state.lives,
    weapon: state.weapon,
  }});
}

// Send new bullets (only when fired, not every frame)
export function sendBullets(bulletArr) {
  if (!mp?.active || !channel || !mp.connected) return;
  channel.send({ type: 'broadcast', event: 'bullets', payload: bulletArr.map(b => ({
    x: Math.round(b.x), y: Math.round(b.y),
    vx: Math.round(b.vx), vy: Math.round(b.vy),
    w: b.w, h: b.h, type: b.type, life: b.life,
    dmg: b.dmg || 1,
  }))});
}

// Host sends enemy state (throttled, ~5fps — enemies move predictably between syncs)
let lastEnemySend = 0;
const ENEMY_INTERVAL = 200; // ~5fps

export function sendEnemies(enemyArr) {
  if (!mp?.active || !mp.isHost || !channel || !mp.connected) return;
  const now = performance.now();
  if (now - lastEnemySend < ENEMY_INTERVAL) return;
  lastEnemySend = now;

  channel.send({ type: 'broadcast', event: 'enemies', payload: enemyArr.map(e => ({
    x: Math.round(e.x), y: Math.round(e.y),
    w: e.w, h: e.h, vx: Math.round(e.vx),
    type: e.type, hp: e.hp, maxHp: e.maxHp, alive: e.alive,
    anim: +(e.anim).toFixed(1),
  }))});
}

// Host sends boss state
export function sendBoss(boss) {
  if (!mp?.active || !mp.isHost || !channel || !mp.connected || !boss) return;
  channel.send({ type: 'broadcast', event: 'boss', payload: {
    x: Math.round(boss.x), y: Math.round(boss.y),
    hp: boss.hp, maxHp: boss.maxHp, phase: boss.phase,
    moveDir: boss.moveDir, anim: +(boss.anim).toFixed(1),
    defeated: boss.defeated,
  }});
}

// ═══════════════════════════════════════════════
//  Disconnect
// ═══════════════════════════════════════════════
export function disconnect() {
  if (channel) {
    channel.send({ type: 'broadcast', event: 'leave', payload: { playerId: mp?.playerId } });
    channel.unsubscribe();
    channel = null;
  }
  if (mp) {
    mp.active = false;
    mp.connected = false;
  }
}

export function getMP() { return mp; }
