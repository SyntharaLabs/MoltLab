// ═══════════════════════════════════════════════════════════
//  MOLTGUNNER — Run & Gun  (Contra-style)
//  Cute Moltling sprite from MoltRunner + 16-bit level art
// ═══════════════════════════════════════════════════════════
import {
  Connection, PublicKey, Transaction, TransactionInstruction, SystemProgram,
} from "https://esm.sh/@solana/web3.js@1.95.2";
import {
  getAssociatedTokenAddress, getMint, getAccount,
  createAssociatedTokenAccountInstruction, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID,
} from "https://esm.sh/@solana/spl-token@0.4.3";
import { CONFIG } from './config.js';
import { createMultiplayer, hostRoom, joinRoom, sendState, sendBullets, sendEnemies, sendBoss, disconnect, getMP } from './multiplayer.js';
import { loadSFX, playSFX, startMusic, stopMusic, setMusicIntensity, setMusicLevel } from './audio.js';

// ── Moltling Color Bridge (identical to MoltRunner) ──
let _clawPalette = null, _clawPaletteHex = null, _clawCheckCounter = 0;
function _buildPalette(hex) {
  const rr = (hex >> 16) & 255, gg = (hex >> 8) & 255, bb = hex & 255;
  const cl = v => Math.max(0, Math.min(255, v | 0));
  return {
    hi:  `rgb(${cl(rr+50)},${cl(gg+50)},${cl(bb+50)})`,
    mid: `rgb(${rr},${gg},${bb})`,
    shd: `rgb(${cl(rr-45)},${cl(gg-45)},${cl(bb-45)})`,
    arm: `rgb(${rr},${gg},${bb})`,
    leg: `rgb(${cl(rr-45)},${cl(gg-45)},${cl(bb-45)})`,
    blush: `rgba(${cl(rr+40)},${cl(gg+40)},${cl(bb+40)},0.35)`,
    glow: `rgba(${rr},${gg},${bb},0.25)`,
  };
}
function _readParentColor() {
  try { const p = window.parent; if (p && p !== window && typeof p._selectedPetHex === 'function') return p._selectedPetHex(); } catch(e) {} return null;
}
function getPalette() {
  if (++_clawCheckCounter > 60 || !_clawPalette) {
    _clawCheckCounter = 0;
    let hex = window._moltlingColor ?? _readParentColor();
    if (hex != null && hex !== _clawPaletteHex) { _clawPaletteHex = hex; _clawPalette = _buildPalette(hex); }
  }
  return _clawPalette || { hi:'#ff5c7a', mid:'#ef233c', shd:'#c1121f', arm:'#ef233c', leg:'#c1121f', blush:'rgba(255,180,193,0.45)', glow:'rgba(239,35,60,0.25)' };
}
window._setMoltlingColor = hex => { _clawPalette = _buildPalette(hex); };
window.addEventListener('message', e => { if (e.data?.type === 'moltlingColor' && e.data.hex != null) { window._moltlingColor = e.data.hex; _clawPalette = _buildPalette(e.data.hex); }});

// ── Canvas ──
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const W = CONFIG.canvasWidth, H = CONFIG.canvasHeight;
canvas.width = W; canvas.height = H;

// ── Load backgrounds (one per level) ──
const bgImages = {};
['jungle','caverns','fortress','ruins','hivemind'].forEach(name => {
  const img = new Image(); img.src = `bg-${name}.png`; bgImages[name] = img;
});
const levelBgMap = { 1:'jungle', 2:'caverns', 3:'fortress', 4:'ruins', 5:'hivemind' };

// ── Procedural starfield ──
const stars = [];
for (let i = 0; i < 150; i++) {
  stars.push({ x: Math.random() * 3000, y: Math.random() * H * 0.65, size: 0.5 + Math.random() * 1.5, br: 0.2 + Math.random() * 0.8, spd: 0.8 + Math.random() * 3 });
}

// ── Mouse ──
let mouseX = W / 2, mouseY = H / 2, mouseDown = false;
// Reset mouseDown on any mouseup anywhere (not just canvas) to prevent auto-fire
document.addEventListener('mouseup', () => { mouseDown = false; });
canvas.addEventListener('mousemove', e => {
  const r = canvas.getBoundingClientRect();
  mouseX = (e.clientX - r.left) * (W / r.width);
  mouseY = (e.clientY - r.top) * (H / r.height);
});
canvas.addEventListener('mousedown', e => { mouseDown = true; });
canvas.addEventListener('mouseup', () => { mouseDown = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.style.cursor = 'none';

// ════════════════════════════════════════════════
//  WALLET & BLOCKCHAIN
// ════════════════════════════════════════════════
let wallet = null;
const connection = new Connection(CONFIG.rpcUrl, "confirmed");
let agiDecimals = 9, agiTokenProgram = null, agiAta = null, x1xAta = null;
let statePda = null, sessionPda = null, sessionBump = null;
let x1xAtaExists = false;

function getProvider() {
  if (window.x1wallet) return window.x1wallet;
  if (window.x1) return window.x1;
  if (window.backpack?.solana) return window.backpack.solana;
  if (window.solana) return window.solana;
  return null;
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  el.classList.add('show');
  setTimeout(() => { el.classList.remove('show'); el.classList.add('hidden'); }, 3000);
}

async function connectWallet() {
  const p = getProvider();
  if (!p) { showToast("No wallet detected — install Backpack or X1 Wallet"); return; }
  try {
    if (p.connect) await p.connect(); else if (p.request) await p.request({ method: "connect" });
    if (!p.publicKey) { showToast("Could not get wallet address"); return; }
    wallet = p;
    window._walletAddress = p.publicKey.toString();
    const addr = p.publicKey.toString();
    const walletBtn = document.getElementById('btn-wallet');
    if (walletBtn) {
      walletBtn.textContent = `🔗 ${addr.slice(0,4)}...${addr.slice(-4)}`;
      walletBtn.classList.add('connected');
    }
    showToast("Wallet connected ✓");
    await loadMintInfo();
    await loadProgramState();
  } catch (e) {
    console.error("Connect error:", e);
    showToast("Connect failed: " + (e.message || ""));
  }
}

async function loadMintInfo() {
  try {
    if (!wallet?.publicKey) return;
    const wk = wallet.publicKey instanceof PublicKey ? wallet.publicKey : new PublicKey(wallet.publicKey.toString());
    const mk = new PublicKey(CONFIG.agiMint);
    const info = await connection.getAccountInfo(mk);
    if (!info) return;
    agiTokenProgram = info.owner;
    const mint = await getMint(connection, mk, "confirmed", agiTokenProgram);
    agiDecimals = mint.decimals;
    agiAta = await getAssociatedTokenAddress(mk, wk, false, agiTokenProgram);
    try { await getAccount(connection, agiAta, "confirmed", agiTokenProgram); }
    catch { showToast("No AGI tokens in wallet"); }
  } catch (e) { console.error("loadMintInfo:", e); }
}

async function loadProgramState() {
  try {
    if (!CONFIG.gameProgramId || !CONFIG.x1xMint || !wallet?.publicKey) return;
    const wk = wallet.publicKey instanceof PublicKey ? wallet.publicKey : new PublicKey(wallet.publicKey.toString());
    const pid = new PublicKey(CONFIG.gameProgramId);
    const am = new PublicKey(CONFIG.agiMint);
    const xm = new PublicKey(CONFIG.x1xMint);
    [statePda] = PublicKey.findProgramAddressSync([new TextEncoder().encode("state"), am.toBuffer(), xm.toBuffer()], pid);
    [sessionPda, sessionBump] = PublicKey.findProgramAddressSync([new TextEncoder().encode("session"), statePda.toBuffer(), wk.toBuffer()], pid);
    x1xAta = await getAssociatedTokenAddress(xm, wk, false, TOKEN_PROGRAM_ID);
    try { await getAccount(connection, x1xAta, "confirmed", TOKEN_PROGRAM_ID); x1xAtaExists = true; } catch { x1xAtaExists = false; }
  } catch (e) { console.error("loadProgramState:", e); }
}

function buildClaimWaveIxData(wave) {
  const d = new Uint8Array(16);
  d.set([97,0,71,158,129,15,24,136], 0); // claim_wave discriminator
  let n = BigInt(wave);
  for (let i = 0; i < 8; i++) { d[8+i] = Number(n & 0xffn); n >>= 8n; }
  return d;
}

async function claimOnChain(waveNum) {
  if (!wallet?.publicKey) { showToast("Connect wallet first"); return false; }
  if (CONFIG.mode === "mock") { showToast(`Mock: Wave ${waveNum} → ${CONFIG.waveX1xMint(waveNum)} X1X!`); return true; }
  if (!CONFIG.gameProgramId || !CONFIG.x1xMint) { showToast("Program not configured"); return false; }

  try {
    setStatus("Claiming rewards... approve in wallet");
    const wk = wallet.publicKey instanceof PublicKey ? wallet.publicKey : new PublicKey(wallet.publicKey.toString());
    if (!agiAta || !statePda || !sessionPda || !x1xAta) {
      showToast("Missing accounts — reconnect wallet"); return false;
    }

    const ixData = buildClaimWaveIxData(waveNum);
    const pid = new PublicKey(CONFIG.gameProgramId);
    const am = new PublicKey(CONFIG.agiMint);
    const xm = new PublicKey(CONFIG.x1xMint);

    const tx = new Transaction();
    if (!x1xAtaExists) {
      tx.add(createAssociatedTokenAccountInstruction(wk, x1xAta, wk, xm, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID));
    }
    tx.add(new TransactionInstruction({
      programId: pid,
      keys: [
        { pubkey: statePda, isSigner: false, isWritable: true },
        { pubkey: sessionPda, isSigner: false, isWritable: true },
        { pubkey: wk, isSigner: true, isWritable: true },
        { pubkey: am, isSigner: false, isWritable: true },
        { pubkey: agiAta, isSigner: false, isWritable: true },
        { pubkey: xm, isSigner: false, isWritable: true },
        { pubkey: x1xAta, isSigner: false, isWritable: true },
        { pubkey: agiTokenProgram || TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: ixData,
    }));

    tx.feePayer = wk;
    const { blockhash } = await connection.getLatestBlockhash();
    tx.recentBlockhash = blockhash;

    const signed = await wallet.signTransaction(tx);
    setStatus("Sending transaction...");
    const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false });
    setStatus(`Confirming: ${sig.slice(0,8)}...`);
    const conf = await connection.confirmTransaction(sig, "confirmed");

    if (conf?.value?.err) {
      showToast("Transaction failed on-chain");
      console.error("TX error:", conf.value.err);
      return false;
    }

    showToast(`✓ Claimed! TX: ${sig.slice(0,8)}...`);
    x1xAtaExists = true;
    return true;
  } catch (e) {
    console.error("Claim error:", e);
    if (e.message?.includes("rejected") || e.message?.includes("User rejected")) {
      showToast("Transaction cancelled");
    } else {
      showToast("Claim failed: " + (e.message || "").slice(0, 60));
    }
    return false;
  }
}

// ════════════════════════════════════════════════
//  TILE-BASED LEVEL (16-bit style)
// ════════════════════════════════════════════════
const T = 20; // tile size (SNES scale)
const GROUND_Y = H - 140; // raised so ground takes more of the screen

// Tile types for rendering
const TILE_EMPTY = 0;
const TILE_DIRT = 1;
const TILE_GRASS_TOP = 2;
const TILE_STONE = 3;
const TILE_STONE_TOP = 4;
const TILE_BRIDGE = 5;
const TILE_METAL = 6;
const TILE_METAL_TOP = 7;
const TILE_VINE = 8;
const TILE_PLATFORM = 9; // pass-through platform: land on top, jump up through, drop down with S+Jump

// Pre-render tile textures to offscreen canvas for 16-bit look
const tileCanvas = document.createElement('canvas');
const tileCtx = tileCanvas.getContext('2d');
const TILE_BASE = 32; // texture render size (stretched to T on draw)
tileCanvas.width = TILE_BASE * 9; tileCanvas.height = TILE_BASE;

function renderTileTextures() {
  const tc = tileCtx;
  const B = TILE_BASE;
  tc.clearRect(0, 0, tileCanvas.width, tileCanvas.height);

  // TILE_DIRT (idx 1) — SNES-style textured dirt
  let ox = B * 1;
  // Base
  tc.fillStyle = '#1e1508'; tc.fillRect(ox, 0, B, B);
  // Subtle horizontal layers (like sediment)
  tc.fillStyle = '#231a0c'; tc.fillRect(ox, 6, B, 3);
  tc.fillStyle = '#1a1206'; tc.fillRect(ox, 16, B, 2);
  tc.fillStyle = '#231a0c'; tc.fillRect(ox, 24, B, 3);
  // Small pebbles — 2x2 pixel dots
  tc.fillStyle = '#2a2010';
  tc.fillRect(ox+4, 4, 2, 2);
  tc.fillRect(ox+18, 10, 2, 2);
  tc.fillRect(ox+8, 20, 2, 2);
  tc.fillRect(ox+24, 26, 2, 2);
  tc.fillRect(ox+14, 2, 2, 2);
  // Darker crevice pixels
  tc.fillStyle = '#140e04';
  tc.fillRect(ox+10, 12, 3, 1);
  tc.fillRect(ox+22, 22, 4, 1);
  tc.fillRect(ox+2, 28, 3, 1);
  // Tiny root bits
  tc.fillStyle = '#2a1a08';
  tc.fillRect(ox+6, 8, 1, 3);
  tc.fillRect(ox+20, 18, 1, 4);
  tc.fillRect(ox+12, 26, 1, 3);

  // TILE_GRASS_TOP (idx 2)
  ox = B * 2;
  // Same uniform dirt under grass — no grid seams
  tc.fillStyle = '#1e1508'; tc.fillRect(ox, 0, B, B);
  // Clean grass strip — stays within tile bounds, no bleed
  tc.fillStyle = '#2d6b2d'; tc.fillRect(ox, 0, B, 5);
  tc.fillStyle = '#3a8a3a'; tc.fillRect(ox, 0, B, 3);
  tc.fillStyle = '#55cc55'; tc.fillRect(ox, 0, B, 1);

  // TILE_STONE (idx 3)
  // TILE_STONE (idx 3)
  ox = B * 3;
  tc.fillStyle = '#3a3a42'; tc.fillRect(ox, 0, B, B);
  tc.fillStyle = '#444450'; tc.fillRect(ox, 0, B, 4); tc.fillRect(ox, 0, 4, B);
  tc.fillStyle = '#2e2e36'; tc.fillRect(ox+B-4, 0, 4, B); tc.fillRect(ox, B-4, B, 4);
  tc.fillStyle = '#2a2a32'; tc.fillRect(ox+6, 8, 10, 2); tc.fillRect(ox+12, 8, 2, 8); tc.fillRect(ox+4, 18, 8, 2);
  // moss removed — no green in ground tiles

  // TILE_STONE_TOP (idx 4)
  ox = B * 4;
  tc.fillStyle = '#3a3a42'; tc.fillRect(ox, 0, B, B);
  tc.fillStyle = '#505060'; tc.fillRect(ox, 0, B, 6);
  tc.fillStyle = '#5a5a6a'; tc.fillRect(ox, 0, B, 3);
  tc.fillStyle = '#2e2e36'; tc.fillRect(ox+B-4, 0, 4, B); tc.fillRect(ox, B-4, B, 4);
  tc.fillStyle = '#2a2a32'; tc.fillRect(ox+6, 12, 8, 2); tc.fillRect(ox+16, 18, 8, 2);

  // TILE_BRIDGE (idx 5)
  ox = B * 5;
  tc.fillStyle = '#5a4a30'; tc.fillRect(ox, 0, B, B);
  tc.fillStyle = '#6a5a40'; tc.fillRect(ox, 0, B, 6);
  tc.fillStyle = '#4a3a20'; tc.fillRect(ox+8, 0, 2, B); tc.fillRect(ox+22, 0, 2, B);
  tc.fillStyle = '#7a6a50'; tc.fillRect(ox, 2, B, 2);
  tc.fillStyle = '#3a2a18'; tc.fillRect(ox, B-2, B, 2);
  tc.fillStyle = '#888'; tc.fillRect(ox+4, 4, 2, 2); tc.fillRect(ox+26, 4, 2, 2);

  // TILE_METAL (idx 6)
  ox = B * 6;
  tc.fillStyle = '#3a3a4a'; tc.fillRect(ox, 0, B, B);
  tc.fillStyle = '#4a4a5a'; tc.fillRect(ox, 0, 2, B); tc.fillRect(ox, 0, B, 2);
  tc.fillStyle = '#2a2a3a'; tc.fillRect(ox+B-2, 0, 2, B); tc.fillRect(ox, B-2, B, 2);
  tc.fillStyle = '#5a5a6a'; tc.fillRect(ox+4, 4, 3, 3); tc.fillRect(ox+B-7, 4, 3, 3); tc.fillRect(ox+4, B-7, 3, 3); tc.fillRect(ox+B-7, B-7, 3, 3);
  tc.fillStyle = '#303040'; tc.fillRect(ox+B/2-1, 0, 2, B);

  // TILE_METAL_TOP (idx 7)
  ox = B * 7;
  tc.fillStyle = '#3a3a4a'; tc.fillRect(ox, 0, B, B);
  tc.fillStyle = '#6a6a7a'; tc.fillRect(ox, 0, B, 4);
  tc.fillStyle = '#5a5a6a'; tc.fillRect(ox, 4, B, 2);
  tc.fillStyle = '#2a2a3a'; tc.fillRect(ox+B-2, 0, 2, B); tc.fillRect(ox, B-2, B, 2);
  tc.fillStyle = '#5a5a6a'; tc.fillRect(ox+6, 10, 3, 3); tc.fillRect(ox+B-9, 10, 3, 3);
  tc.fillStyle = '#aa8800'; tc.fillRect(ox, 0, 5, 2); tc.fillRect(ox+10, 0, 5, 2); tc.fillRect(ox+20, 0, 5, 2);

  // TILE_VINE (idx 8)
  ox = B * 8;
  tc.fillStyle = '#1a4a1a'; tc.fillRect(ox+12, 0, 6, B);
  tc.fillStyle = '#2a6a2a'; tc.fillRect(ox+14, 0, 2, B);
  tc.fillStyle = '#3a8a3a'; tc.fillRect(ox+6, 6, 8, 4); tc.fillRect(ox+18, 14, 8, 4); tc.fillRect(ox+4, 22, 8, 4);

  // TILE_PLATFORM (idx 9) — uniform dirt (edge drawn in drawTile when top is exposed)
  ox = B * 9;
  tc.fillStyle = '#1e1508'; tc.fillRect(ox, 0, B, B);
}
// Expand tile canvas to fit 10 tiles
tileCanvas.width = TILE_BASE * 10;
renderTileTextures();

function drawTile(type, sx, sy, r, c) {
  if (type === TILE_EMPTY) return;
  const rx = Math.floor(sx), ry = Math.floor(sy);
  ctx.drawImage(tileCanvas, TILE_BASE * type, 0, TILE_BASE, TILE_BASE, rx, ry, T + 1, T + 1);
  // Platform top edge — teal line only on the topmost platform tile
  if (type === TILE_PLATFORM && r > 0 && c >= 0 && c < level.cols) {
    const above = level.grid[r-1]?.[c] ?? 0;
    if (above === TILE_EMPTY || above === TILE_VINE) {
      ctx.fillStyle = '#22aa88'; ctx.fillRect(rx, ry, T + 1, 3);
      ctx.fillStyle = '#44ddbb'; ctx.fillRect(rx, ry, T + 1, 1);
    }
  }
}

// ── Level builder (tile-based) ──
function buildLevel(wave) {
  const cols = 900;
  const rows = Math.ceil(H / T);
  const grid = Array.from({length: rows}, () => new Uint8Array(cols));
  let _shelves = [];

  // Helper: fill rect of tiles
  function fillTiles(cx, cy, cw, ch, type) {
    for (let y = cy; y < cy + ch && y < rows; y++)
      for (let x = cx; x < cx + cw && x < cols; x++)
        if (y >= 0 && x >= 0) grid[y][x] = type;
  }
  // Fill ground row with grass top + dirt below
  function ground(cx, cw, topRow) {
    fillTiles(cx, topRow, cw, 1, TILE_GRASS_TOP);
    fillTiles(cx, topRow + 1, cw, rows - topRow - 1, TILE_DIRT);
  }
  // Stone platform
  function stonePlat(cx, cw, row) {
    fillTiles(cx, row, cw, 1, TILE_STONE_TOP);
  }
  // Metal platform
  function metalPlat(cx, cw, row) {
    fillTiles(cx, row, cw, 1, TILE_METAL_TOP);
  }
  // Bridge
  function bridge(cx, cw, row) {
    fillTiles(cx, row, cw, 1, TILE_BRIDGE);
  }
  // Wall (stone column)
  function wall(cx, row, h) {
    fillTiles(cx, row, 1, 1, TILE_STONE_TOP);
    fillTiles(cx, row + 1, 1, h - 1, TILE_STONE);
  }
  // Metal wall
  function metalWall(cx, row, h) {
    fillTiles(cx, row, 2, 1, TILE_METAL_TOP);
    fillTiles(cx, row + 1, 2, h - 1, TILE_METAL);
  }

  const G = Math.floor(GROUND_Y / T); // base ground row
  const lvl = ((wave - 1) % 5) + 1; // cycle through 5 levels

  // ═══ CONTRA-STYLE LEVELS ═══

  if (lvl === 1) {
  // ═══ LEVEL 1: ALIEN JUNGLE ═══
  // Contra-style: continuous ground + 2 pass-through platform tiers + pits
  // TIER 1: Ground (G) — always present except at pits
  // TIER 2: Mid platforms (G-5) — pass-through, jump up from below
  // TIER 3: High platforms (G-9) — pass-through, top tier

  function plat(cx, cw, row) { fillTiles(cx, row, cw, 1, TILE_PLATFORM); }
  // Shelf — ONLY the top row is a tile. Nothing below — open air.
  // The visual dirt fill is drawn in the render function, not as tiles.
  function shelf(cx, cw, row) {
    fillTiles(cx, row, cw, 1, TILE_PLATFORM);     // top — the only collidable surface
    // Store shelf info for visual rendering
    if (!_shelves) _shelves = [];
    _shelves.push({ col: cx, width: cw, row: row });
  }
  function vine(cx, fromRow, toRow) {
    for (let r = fromRow; r <= toRow; r++) {
      if (r >= 0 && r < rows && cx >= 0 && cx < cols) grid[r][cx] = TILE_VINE;
    }
  }

  // === CONTRA-STYLE RAISED GROUND ===
  // Ground rises and falls. Solid dirt underneath. Jump up ledges.

  // ====================================================
  //  CONTRA-STYLE LEVEL 1: ALIEN JUNGLE
  //  Long horizontal runs + distinct vertical sections
  //  Ground = solid (grass top + dirt fill)
  //  Platforms = pass-through (jump up, drop down)
  // ====================================================

  // ====================================================
  //  THREE HORIZONTAL PLANES — stacked, full width
  //  Base = solid ground, Mid + High = thick pass-through
  //  Jump up through mid/high, drop down with S+Space
  // ====================================================

  // Raised floor: grass top + 2 rows dirt. Jump through from below, land on top.
  function floor(cx, cw, topRow) {
    fillTiles(cx, topRow, cw, 1, TILE_PLATFORM);     // grass surface
    fillTiles(cx, topRow+1, cw, 2, TILE_PLATFORM);   // dirt
  }

  // ═══ LEVEL 1: NEON JUNGLE ═══
  // TIER 1: Ground (G) — solid, with pits for jumping
  ground(0, 75, G);
  // pit (75-78)
  ground(79, 55, G);
  // pit (134-137)
  ground(138, 85, G);
  // bridge
  bridge(223, 5, G);
  ground(228, 80, G);
  // pit (308-311)
  ground(312, 85, G);
  // pit (397-400)
  ground(401, 90, G);          // boss arena
  ground(492, 65, G);
  // pit (557-560)
  ground(561, 85, G);
  // pit (646-649)
  ground(650, 90, G);
  // bridge
  bridge(741, 5, G);
  ground(746, 85, G);
  ground(831, 60, G);          // final boss

  // ═══ TIER 2: MID PLATFORMS at G-4 — pass-through, jump up from ground ═══
  // Long continuous runs with small gaps. Player learns to use vertical space.
  // No tier 2 for first 40 cols (intro area — ground only)

  shelf(40, 120, G-4);       // first mid run — long intro stretch
  // gap (160-167)
  shelf(168, 140, G-4);      // second mid — longest continuous run
  // gap (308-315)
  shelf(316, 130, G-4);      // third mid — combat arena above
  // gap (446-453)
  shelf(454, 120, G-4);      // fourth mid — deep jungle
  // gap (574-581)
  shelf(582, 130, G-4);      // fifth mid — approaching end
  // gap (712-719)
  shelf(720, 140, G-4);      // sixth mid — final stretch to boss
  // gap (860-867) — boss arena, no platforms

  // ═══ TIER 3: HIGH PLATFORMS at G-8 — top tier, pass-through ═══
  // Shorter sections, staggered offsets from tier 2. Requires double-jump feel.
  // Start later than tier 2 — player earns the high ground.

  shelf(80, 100, G-8);       // first high run — above mid section 1
  // gap (180-195)
  shelf(196, 110, G-8);      // second high — offset from mid
  // gap (306-320)
  shelf(321, 100, G-8);      // third high — combat zone
  // gap (421-440)
  shelf(441, 110, G-8);      // fourth high — deep jungle canopy
  // gap (551-570)
  shelf(571, 100, G-8);      // fifth high
  // gap (671-695)
  shelf(696, 120, G-8);      // sixth high — final approach

  // ═══ TIER 4: SKY PLATFORMS at G-11 — jumpable from tier 3 (G-8), just 3 rows up ═══
  // Gap is 3 rows = 60px, within jump height. Wide enough to fight on.
  plat(110, 12, G-11);
  plat(250, 10, G-11);
  plat(400, 12, G-11);
  plat(540, 10, G-11);
  plat(680, 12, G-11);

  // ═══ CANOPY PLATFORMS at G-14 — small stepping stones between sky plats ═══
  // Jump across these like treetops. Reachable from sky platforms (3 rows up).
  plat(145, 6, G-14);
  plat(285, 6, G-14);
  plat(435, 6, G-14);
  plat(575, 6, G-14);
  plat(715, 6, G-14);

  // ═══ SECRET PLATFORMS at G-17 — highest point, best loot ═══
  // Reachable by vine from canopy platforms
  plat(155, 8, G-17);
  plat(445, 8, G-17);
  plat(725, 8, G-17);

  // ═══ VINES — logical connections between tiers ═══
  // RULE: every vine starts on a platform you can stand on and leads UP to another platform

  // Vines from TIER 2 (G-4) up to TIER 3 (G-8) — for players who missed the jump
  vine(60, G-8, G-4);     // left side shortcut up
  vine(330, G-8, G-4);    // mid-level shortcut
  vine(590, G-8, G-4);    // right side shortcut

  // Vines from SKY PLATFORMS (G-11) up to CANOPY (G-14)
  vine(150, G-14, G-11);  // connects sky plat 1 → canopy 1
  vine(290, G-14, G-11);  // sky 2 → canopy 2
  vine(440, G-14, G-11);  // sky 3 → canopy 3
  vine(580, G-14, G-11);  // sky 4 → canopy 4
  vine(720, G-14, G-11);  // sky 5 → canopy 5

  // Vines from CANOPY (G-14) up to SECRET platforms (G-17)
  vine(160, G-17, G-14);  // canopy 1 → secret 1
  vine(440, G-17, G-14);  // canopy 3 → secret 2
  vine(720, G-17, G-14);  // canopy 5 → secret 3

  // Old vine array removed — using sparse vines from level design above

  return { grid, cols, rows, width:cols*T, bossX:860*T, lvl, shelves: _shelves,
    turrets:[
      {col:70,row:G-5,hp:3,maxHp:3,cooldown:2.5,_timer:1},     // on tier 2
      {col:200,row:G-9,hp:3,maxHp:3,cooldown:2.0,_timer:1.5},  // on tier 3
      {col:330,row:G-5,hp:3,maxHp:3,cooldown:2.0,_timer:1},    // on tier 2
      {col:460,row:G-9,hp:4,maxHp:4,cooldown:1.8,_timer:1},    // on tier 3
      {col:600,row:G-5,hp:4,maxHp:4,cooldown:1.5,_timer:1},    // on tier 2
      {col:730,row:G-9,hp:4,maxHp:4,cooldown:1.5,_timer:1},    // on tier 3
    ],
    decorVines:[{col:25,row:0,len:12},{col:100,row:0,len:10},{col:190,row:0,len:11},{col:280,row:0,len:10},{col:380,row:0,len:11},{col:480,row:0,len:9},{col:580,row:0,len:10},{col:700,row:0,len:9}],
    floatingPickups:[
      {col:115,row:G-12},{col:255,row:G-12},{col:405,row:G-12},{col:545,row:G-12},{col:685,row:G-12},  // sky platforms
      {col:158,row:G-18},{col:448,row:G-18},{col:728,row:G-18},  // secret platforms — best loot
    ],
  };

  } else if (lvl === 2) {
  // ═══ LEVEL 2: UNDERGROUND CAVERNS ═══
  ground(0, 5, G); fillTiles(0,1,8,2,TILE_STONE);
  ground(3, 4, G-3); ground(5, 3, G-3);
  ground(8, 4, G); ground(10, 3, G-3); ground(12, 4, G-3);
  fillTiles(8,1,12,2,TILE_STONE);
  ground(16, 3, G); ground(18, 4, G-3);
  ground(22, 5, G); ground(24, 3, G-3); ground(26, 3, G-3);
  ground(31, 3, G-2); ground(35, 3, G-3); ground(39, 3, G-2);
  ground(43, 5, G); ground(43, 4, G-3);
  fillTiles(43,2,18,2,TILE_STONE);
  ground(47, 3, G-3); ground(50, 4, G-3); ground(53, 3, G-3);
  ground(56, 4, G); ground(58, 3, G-3); ground(60, 3, G-3);
  ground(64, 3, G); ground(64, 3, G-3); ground(66, 3, G-3); ground(64, 3, G-7);
  ground(69, 4, G-8); ground(72, 3, G-3); ground(74, 3, G-4); ground(76, 4, G-2);
  ground(79, 5, G);
  bridge(84, 3, G); ground(84, 3, G-3); ground(87, 3, G-3);
  bridge(90, 3, G); ground(93, 4, G-3); ground(96, 3, G-3);
  ground(99, 5, G); ground(99, 4, G-3);
  fillTiles(104,G-7,16,1,TILE_METAL_TOP);
  ground(104, 4, G); ground(106, 4, G-3); ground(110, 4, G-3);
  ground(113, 4, G); ground(115, 4, G-3); ground(118, 3, G-3);
  metalWall(120,G-4,4);
  ground(122, 3, G-2); ground(124, 4, G);
  ground(128, 20, G); ground(131, 5, G-3); ground(141, 5, G-3);
  ground(136, 5, G-3); ground(134, 3, G-4); ground(139, 3, G-4);
  return { grid, cols, rows, width:cols*T, bossX:138*T, lvl,
    turrets:[{col:37,row:G-4,hp:3,maxHp:3,cooldown:2.0,_timer:1},{col:109,row:G-7,hp:4,maxHp:4,cooldown:1.8,_timer:2},{col:119,row:G-5,hp:4,maxHp:4,cooldown:2.0,_timer:1}],
    decorVines:[{col:5,row:2,len:4},{col:20,row:2,len:5},{col:45,row:3,len:3},{col:70,row:0,len:8},{col:100,row:0,len:6}],
  };

  } else if (lvl === 3) {
  // ═══ LEVEL 3: FORTRESS INTERIOR ═══
  ground(0, 5, G); metalPlat(3, 4, G-3);
  ground(7, 4, G); metalPlat(9, 4, G-3); metalPlat(12, 3, G-3);
  ground(15, 4, G); ground(17, 3, G-2);
  fillTiles(20,G-7,25,1,TILE_METAL_TOP);
  ground(20, 4, G); metalPlat(22, 4, G-3); metalPlat(25, 3, G-3);
  ground(28, 3, G); metalPlat(30, 4, G-3);
  ground(34, 4, G); metalPlat(36, 4, G-3); metalPlat(38, 3, G-3);
  ground(41, 3, G); metalPlat(43, 4, G-3);
  ground(48, 4, G); metalWall(48,G-6,6); metalWall(55,G-6,6);
  metalPlat(50, 4, G-3); metalPlat(52, 3, G-3);
  ground(56, 4, G); ground(58, 3, G-2);
  ground(62, 3, G); metalWall(65,G-3,3); ground(67, 3, G);
  metalPlat(63, 3, G-3); metalPlat(68, 3, G-3);
  ground(71, 3, G); metalWall(74,G-4,4); ground(76, 3, G);
  metalPlat(72, 3, G-4); metalPlat(77, 3, G-4); metalPlat(74, 4, G-3);
  ground(80, 4, G); ground(82, 3, G-2);
  ground(86, 3, G); ground(86, 3, G-3); metalPlat(88, 3, G-3);
  ground(86, 3, G-7); ground(90, 4, G-8);
  ground(93, 3, G-3); ground(95, 3, G-4); ground(97, 4, G-2);
  ground(100, 5, G);
  fillTiles(105,G-7,20,1,TILE_METAL_TOP);
  ground(105, 4, G); metalPlat(107, 4, G-3); ground(111, 4, G);
  metalPlat(113, 4, G-3); metalPlat(115, 3, G-3);
  ground(118, 4, G); metalPlat(120, 4, G-3);
  metalWall(124,G-4,4);
  ground(127, 20, G); metalPlat(130, 5, G-3); metalPlat(140, 5, G-3);
  metalPlat(135, 5, G-3); ground(133, 3, G-4); ground(138, 3, G-4);
  return { grid, cols, rows, width:cols*T, bossX:137*T, lvl,
    turrets:[{col:24,row:G-4,hp:3,maxHp:3,cooldown:1.8,_timer:1},{col:37,row:G-4,hp:3,maxHp:3,cooldown:2.0,_timer:2},
      {col:73,row:G-5,hp:3,maxHp:3,cooldown:2.2,_timer:1},{col:123,row:G-5,hp:4,maxHp:4,cooldown:1.5,_timer:1}],
    decorVines:[],
  };

  } else if (lvl === 4) {
  // ═══ LEVEL 4: CORRUPTED RUINS ═══
  ground(0, 5, G); ground(3, 3, G-3);
  wall(8,G-6,3); wall(13,G-6,3);
  ground(8, 6, G); ground(9, 4, G-3); ground(9, 3, G-3);
  ground(15, 4, G); ground(17, 3, G-2);
  stonePlat(21, 3, G-2); stonePlat(25, 3, G-3); stonePlat(29, 3, G-2);
  ground(33, 4, G); ground(35, 3, G-3);
  ground(39, 3, G); wall(39,G-4,1); ground(41, 3, G-3);
  ground(44, 4, G); wall(44,G-4,1); ground(46, 3, G-3); ground(48, 3, G-3);
  ground(51, 4, G); wall(51,G-5,2); ground(53, 3, G-3);
  ground(56, 5, G);
  ground(61, 3, G-2); bridge(65, 3, G); ground(68, 3, G-3);
  bridge(72, 3, G); ground(75, 3, G-2); ground(78, 4, G);
  ground(82, 4, G); ground(84, 4, G-3); ground(86, 3, G-3);
  ground(89, 4, G); ground(91, 4, G-3); ground(93, 3, G-3);
  wall(88,G-4,1); wall(95,G-4,1);
  ground(96, 4, G); ground(98, 3, G-2);
  fillTiles(102,G-6,16,1,TILE_STONE_TOP);
  ground(102, 3, G); ground(104, 4, G-3); ground(107, 3, G-3);
  ground(110, 4, G); ground(112, 4, G-3); ground(115, 3, G-3);
  wall(117,G-4,4);
  ground(120, 20, G); ground(123, 4, G-3); ground(133, 4, G-3);
  ground(128, 5, G-3); ground(126, 3, G-4); ground(131, 3, G-4);
  wall(120,G-3,3); wall(139,G-3,3);
  return { grid, cols, rows, width:cols*T, bossX:130*T, lvl,
    turrets:[{col:48,row:G-7,hp:3,maxHp:3,cooldown:2.2,_timer:1},{col:93,row:G-7,hp:3,maxHp:3,cooldown:2.0,_timer:2},{col:116,row:G-5,hp:4,maxHp:4,cooldown:1.8,_timer:1}],
    decorVines:[{col:10,row:0,len:10},{col:30,row:0,len:8},{col:42,row:0,len:9},{col:63,row:0,len:7},{col:85,row:0,len:10},{col:105,row:0,len:6},{col:125,row:0,len:8}],
  };

  } else {
  // ═══ LEVEL 5: HIVEMIND CORE ═══
  ground(0, 4, G); ground(2, 3, G-3); ground(4, 3, G-3);
  ground(7, 3, G-3); ground(9, 4, G);
  fillTiles(13,1,10,2,TILE_STONE);
  ground(13, 3, G); ground(15, 3, G-3); ground(17, 3, G-3);
  ground(20, 3, G-3); ground(22, 4, G);
  ground(26, 3, G-2); ground(28, 3, G-4); ground(30, 3, G-3);
  ground(32, 3, G-4); ground(34, 3, G-2); ground(36, 4, G);
  ground(38, 3, G-3); ground(40, 3, G-3); ground(42, 3, G-7);
  ground(44, 3, G-3); ground(46, 3, G-3); ground(48, 4, G);
  fillTiles(52,1,16,2,TILE_STONE);
  ground(52, 4, G); ground(54, 3, G-3); ground(57, 4, G-3);
  ground(61, 3, G-3); ground(64, 4, G);
  ground(59, 3, G); ground(56, 3, G);
  ground(68, 3, G-2); ground(71, 3, G-4); ground(74, 3, G-3);
  ground(77, 3, G-4); ground(80, 3, G-2); ground(83, 3, G);
  ground(85, 3, G-3); ground(87, 3, G-3); ground(89, 3, G-7);
  ground(91, 3, G-3); ground(93, 3, G-3); ground(95, 4, G);
  fillTiles(99,1,12,2,TILE_STONE);
  ground(99, 3, G); metalWall(102,G-3,3);
  ground(99, 3, G-3); ground(101, 3, G-3);
  ground(104, 3, G-7); ground(104, 3, G-3); ground(106, 3, G-3);
  metalWall(109,G-3,3); ground(107, 3, G); ground(110, 4, G);
  ground(114, 3, G-2); ground(116, 3, G-4); ground(118, 3, G-3); ground(120, 3, G-8);
  ground(122, 3, G-3); ground(124, 3, G-4); ground(126, 3, G-2); ground(128, 4, G);
  metalWall(132,G-6,6); metalWall(133,G-6,6);
  ground(130, 3, G-2); ground(130, 3, G-4);
  ground(134, 3, G-4); ground(134, 3, G-2); ground(136, 4, G);
  ground(140, 24, G);
  ground(143, 5, G-3); ground(153, 5, G-3);
  ground(148, 5, G-3); ground(146, 3, G-4); ground(151, 3, G-4);
  ground(149, 3, G-8);
  return { grid, cols, rows, width:cols*T, bossX:150*T, lvl,
    turrets:[{col:57,row:G-7,hp:4,maxHp:4,cooldown:1.8,_timer:1},{col:89,row:G-8,hp:4,maxHp:4,cooldown:1.5,_timer:2},
      {col:101,row:G-4,hp:4,maxHp:4,cooldown:1.5,_timer:1},{col:131,row:G-7,hp:5,maxHp:5,cooldown:1.3,_timer:1}],
    decorVines:[{col:6,row:0,len:6},{col:20,row:1,len:5},{col:40,row:0,len:7},{col:55,row:2,len:4},{col:80,row:0,len:8},{col:120,row:0,len:6},{col:145,row:0,len:5}],
  };
  } // end level select
}

let level = buildLevel(1);

// Collision check: is there a solid tile at world position?
function isVine(wx, wy) {
  const c = Math.floor(wx / T), r = Math.floor(wy / T);
  if (r < 0 || r >= level.rows || c < 0 || c >= level.cols) return false;
  return level.grid[r][c] === TILE_VINE;
}

function isSolid(wx, wy) {
  const c = Math.floor(wx / T), r = Math.floor(wy / T);
  if (r < 0 || r >= level.rows || c < 0 || c >= level.cols) return false;
  const tile = level.grid[r][c];
  return tile !== TILE_EMPTY && tile !== TILE_VINE && tile !== TILE_PLATFORM;
}
function isPlatform(wx, wy) {
  const c = Math.floor(wx / T), r = Math.floor(wy / T);
  if (r < 0 || r >= level.rows || c < 0 || c >= level.cols) return false;
  return level.grid[r][c] === TILE_PLATFORM;
}
function isSolidOrPlatform(wx, wy) {
  const c = Math.floor(wx / T), r = Math.floor(wy / T);
  if (r < 0 || r >= level.rows || c < 0 || c >= level.cols) return false;
  const tile = level.grid[r][c];
  return tile !== TILE_EMPTY && tile !== TILE_VINE;
}

// Robust tile collision: sweep from previous position to new position
let dropThroughTimer = 0; // when > 0, player ignores platforms

function tileCollideY(ex, ey, ew, eh, evy, prevY, ignorePlatforms) {
  let onGround = false;
  const margin = 3;

  if (evy >= 0) {
    const prevBottom = (prevY || ey) + eh;
    const newBottom = ey + eh;
    const startRow = Math.max(0, Math.floor(prevBottom / T));
    const endRow = Math.min(level.rows - 1, Math.floor(newBottom / T));

    for (let r = startRow; r <= endRow; r++) {
      for (let x = ex + margin; x < ex + ew - margin; x += 6) {
        const c = Math.floor(x / T);
        if (c < 0 || c >= level.cols) continue;
        const tile = level.grid[r][c];
        if (tile === TILE_EMPTY || tile === TILE_VINE) continue;
        // Pass-through platforms: only collide when falling onto top, skip if dropping
        if (tile === TILE_PLATFORM) {
          if (ignorePlatforms) continue;
          // Only land if previous bottom was above this tile
          if (prevBottom > r * T + 4) continue;
        }
        ey = r * T - eh;
        onGround = true;
        break;
      }
      if (onGround) break;
    }
  }

  if (evy < 0) {
    const r = Math.floor(ey / T);
    if (r >= 0 && r < level.rows) {
      for (let x = ex + margin; x < ex + ew - margin; x += 6) {
        const c = Math.floor(x / T);
        if (c < 0 || c >= level.cols) continue;
        const tile = level.grid[r][c];
        // Don't bonk head on platforms — jump through them
        if (tile === TILE_PLATFORM || tile === TILE_VINE || tile === TILE_EMPTY) continue;
        ey = (r + 1) * T;
        evy = 0;
        break;
      }
    }
  }
  return { y: ey, vy: evy, onGround };
}

function tileCollideX(ex, ey, ew, eh, evx) {
  const margin = 3;
  if (evx > 0) {
    const c = Math.floor((ex + ew) / T);
    if (c >= 0 && c < level.cols) {
      for (let y = ey + margin; y < ey + eh - margin; y += 6) {
        const r = Math.floor(y / T);
        if (r < 0 || r >= level.rows) continue;
        const tile = level.grid[r][c];
        if (tile !== TILE_EMPTY && tile !== TILE_VINE && tile !== TILE_PLATFORM) { ex = c * T - ew; break; }
      }
    }
  }
  if (evx < 0) {
    const c = Math.floor(ex / T);
    if (c >= 0 && c < level.cols) {
      for (let y = ey + margin; y < ey + eh - margin; y += 6) {
        const r = Math.floor(y / T);
        if (r < 0 || r >= level.rows) continue;
        const tile = level.grid[r][c];
        if (tile !== TILE_EMPTY && tile !== TILE_VINE && tile !== TILE_PLATFORM) { ex = (c + 1) * T; break; }
      }
    }
  }
  return { x: ex };
}

// ════════════════════════════════════════════════
//  GAME STATE
// ════════════════════════════════════════════════
const game = {
  state: 'title',
  wave: 1,
  lives: CONFIG.playerLives,
  score: 0,
  kills: 0,
  killTarget: 15,
  totalAgiBurned: 0,
  totalX1xMinted: 0,
  cameraX: 0,
  spawnTimer: 0,
  spawnInterval: CONFIG.spawnInterval,
  enemiesSpawned: 0,
  allSpawned: false,
  deathTimer: 0,
  invincibleTimer: 0,
  shakeTimer: 0,
  shakeIntensity: 0,
};

// ── Player ──
const PW = 36, PH = 44; // SNES-scale chunky moltling
const player = {
  x: 60, y: GROUND_Y - PH,
  vx: 0, vy: 0,
  onGround: false,
  onVine: false,
  facingRight: true,
  legFrame: 0,
  aimAngle: 0,
  shootTimer: 0,
  weapon: 'normal',
  weaponTimer: 0,
  muzzleFlash: 0,
  hp: CONFIG.playerMaxHp,
};

let bullets = [], enemies = [], particles = [], pickups = [], damageNumbers = [];
let trails = []; // neon trail system
let boss = null; // boss entity

// ── Input ──
const keys = {};
document.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (game.state === 'title' && e.code === 'Enter') { e.preventDefault(); startGame(); }
  if (game.state === 'waveClear' && e.code === 'Enter') claimAndNext();
  if (game.state === 'gameOver' && e.code === 'Enter') resetGame();
  if (game.state === 'playing') e.preventDefault();
});
document.addEventListener('keyup', e => { keys[e.code] = false; });
canvas.addEventListener('mousedown', () => { mouseDown = true; if (game.state === 'title') startGame(); });
canvas.addEventListener('mouseup', () => { mouseDown = false; });

// ── UI ──
const ui = {
  lives: document.getElementById('hud-lives'),
  wave: document.getElementById('hud-wave'),
  score: document.getElementById('hud-score'),
  kills: document.getElementById('hud-kills'),
  agi: document.getElementById('hud-agi'),
  x1x: document.getElementById('hud-x1x'),
  weapon: document.getElementById('hud-weapon'),
  status: document.getElementById('status-text'),
  overlay: document.getElementById('overlay'),
  overlayTitle: document.getElementById('overlay-title'),
  overlaySubtitle: document.getElementById('overlay-subtitle'),
  startBtn: document.getElementById('btn-start'),
  claimBtn: document.getElementById('btn-claim'),
};

function updateHUD() {
  if (ui.lives) ui.lives.textContent = '❤️'.repeat(Math.max(0, game.lives)) + ' ' + '🟢'.repeat(Math.max(0, player.hp)) + '⚫'.repeat(Math.max(0, CONFIG.playerMaxHp - player.hp));
  if (ui.wave) ui.wave.textContent = `Wave ${game.wave}`;
  if (ui.score) ui.score.textContent = game.score.toLocaleString();
  if (ui.kills) ui.kills.textContent = `${game.kills}/${game.killTarget}`;
  if (ui.agi) ui.agi.textContent = game.totalAgiBurned;
  if (ui.x1x) ui.x1x.textContent = game.totalX1xMinted;
  if (ui.weapon) {
    const w = player.weapon;
    ui.weapon.textContent = w === 'spread' ? '🔫 SPREAD' : w === 'rapid' ? '🔫 RAPID' : w === 'laser' ? '🔫 LASER' : '🔫';
    ui.weapon.style.color = w === 'spread' ? '#ff44ff' : w === 'rapid' ? '#44ffff' : w === 'laser' ? '#ff4444' : '#aaa';
  }
}
function setStatus(msg) { if (ui.status) ui.status.textContent = msg; }
function showOverlay(title, sub, btn) {
  if (ui.overlay) ui.overlay.classList.remove('hidden');
  if (ui.overlayTitle) ui.overlayTitle.textContent = title;
  if (ui.overlaySubtitle) ui.overlaySubtitle.textContent = sub;
  if (ui.startBtn) ui.startBtn.classList.toggle('hidden', btn !== 'start');
  if (ui.claimBtn) ui.claimBtn.classList.toggle('hidden', btn !== 'claim');
  const coopBtn = document.getElementById('btn-coop');
  if (coopBtn) coopBtn.classList.toggle('hidden', btn !== 'start');
}
function hideOverlay() { if (ui.overlay) ui.overlay.classList.add('hidden'); }

// ── SFX (using audio.js engine with AI-generated sounds) ──
const sfxShoot = () => playSFX('shoot');
const sfxSpread = () => playSFX('spread');
const sfxLaser = () => playSFX('laser');
const sfxHit = () => playSFX('hit', 0.7);
const sfxKill = () => playSFX('explode');
const sfxDeath = () => playSFX('death');
const sfxPickup = () => playSFX('pickup');
const sfxWaveClear = () => { playSFX('victory'); stopMusic(); };
const sfxJump = () => playSFX('jump', 0.3);
const sfxExplosion = () => playSFX('explode');

function screenShake(i, d) { game.shakeTimer = d; game.shakeIntensity = i; }

// ── Game flow ──
function startGame() {
  // Require wallet connection before playing
  if (!wallet && CONFIG.mode === 'live') {
    showToast('⚠️ Connect your wallet first!');
    connectWallet();
    return;
  }
  mouseDown = false; // prevent auto-fire from menu click
  game.state = 'playing'; game.wave = 1; game.lives = CONFIG.playerLives;
  game.score = 0; game.kills = 0; game.killTarget = 35;
  game.cameraX = 0; game.spawnTimer = 0; game.enemiesSpawned = 0; game.bossIntro = false;
  game.allSpawned = false; game.invincibleTimer = 2.5;
  game.spawnInterval = CONFIG.spawnInterval;
  player.vx = 0; player.vy = 0;
  player.weapon = 'normal'; player.weaponTimer = 0; player.muzzleFlash = 0;
  player.hp = CONFIG.playerMaxHp;
  level = buildLevel(1);
  // Position player on ground at spawn point
  player.x = 16; // start near left edge
  player.y = GROUND_Y - PH; // always start on ground level
  console.log('[MoltGunner] Game started. Player:', player.x, player.y, 'State:', game.state, 'Enemies:', enemies.length);
  bullets = []; enemies = []; particles = []; pickups = []; damageNumbers = []; trails = []; boss = null;
  // Pre-spawn enemies on different tiers
  const preG = Math.floor(GROUND_Y / T);
  const preTiers = [preG, preG-5, preG-9, preG, preG-5, preG, preG-9];
  for (let i = 0; i < 7; i++) {
    const ex = 600 + i * 200 + Math.random() * 100; // far ahead — player has to walk into them
    const roll = Math.random();
    const type = roll<0.35?'runner': roll<0.6?'soldier': roll<0.8?'flyer':'heavy';
    const ew = type==='heavy'?48: type==='soldier'?32: type==='flyer'?32:30;
    const eh = type==='heavy'?48: type==='soldier'?34: type==='flyer'?28:28;
    let ey;
    if (type==='flyer') { ey = 50+Math.random()*(GROUND_Y-150); }
    else { ey = findGroundY(ex) - eh; }
    const speed = type==='runner'?110+Math.random()*40: type==='heavy'?30+Math.random()*15: 50+Math.random()*25;
    // Pre-spawned enemies start stationary — AI takes over when player is near
    enemies.push({ x:ex, y:ey, w:ew, h:eh, vx:0, vy:0, type,
      hp: type==='heavy'?4: type==='soldier'?2:1,
      maxHp: type==='heavy'?4: type==='soldier'?2:1,
      shootTimer: 1+Math.random()*2,
      alive:true, flash:0, anim:Math.random()*10 });
    game.enemiesSpawned++;
  }
  // Spawn pickups on floating platforms
  if (level.floatingPickups) {
    for (const fp of level.floatingPickups) {
      const r = Math.random();
      const type = r<0.3?'spread': r<0.55?'rapid': r<0.75?'laser':'life';
      pickups.push({ x: fp.col*T + T/2, y: fp.row*T - 20, type, w:18, h:18, life:999 });
    }
  }
  const levelNames = ['', 'ALIEN JUNGLE', 'UNDERGROUND CAVERNS', 'FORTRESS INTERIOR', 'CORRUPTED RUINS', 'HIVEMIND CORE'];
  const lvlName = levelNames[level.lvl] || `LEVEL ${level.lvl}`;
  hideOverlay(); setStatus(`Wave ${game.wave} — ${lvlName} — Eliminate all hostiles!`); updateHUD();
  setMusicLevel(level.lvl); setMusicIntensity('normal'); startMusic();
}
function resetGame() { game.totalAgiBurned = 0; game.totalX1xMinted = 0; startGame(); }

function playerHit(dmg = 1) {
  if (game.invincibleTimer > 0) return;
  player.hp -= dmg;
  sfxHit(); screenShake(4, 0.2);
  spawnBurst(player.x + PW/2, player.y + PH/2, 8, ['#ff4444','#ff8800','#fff']);
  spawnDmgNum(player.x + PW/2, player.y - 10, `-${dmg} HP`, '#ff4444');
  game.invincibleTimer = 1.0; // brief invincibility after hit
  if (player.hp <= 0) {
    playerDie();
  }
  updateHUD();
}

function playerDie() {
  game.lives--;
  player.hp = CONFIG.playerMaxHp; // reset HP for next life
  sfxDeath(); screenShake(8, 0.4);
  spawnBurst(player.x + PW/2, player.y + PH/2, 20, ['#ff4444','#ff8800','#ffff00','#fff']);
  if (game.lives <= 0) {
    game.state = 'gameOver';
    stopMusic();
    showOverlay('GAME OVER', `Score: ${game.score.toLocaleString()} · Kills: ${game.kills}\n\nPress ENTER to restart`, 'start');
    if (ui.startBtn) ui.startBtn.textContent = '🔄 RESTART';
  } else { game.state = 'dead'; game.deathTimer = 1.2; }
  updateHUD();
}
function respawn() {
  game.state = 'playing';
  player.x = game.cameraX + 60;
  // Find actual ground at respawn position so we don't spawn inside terrain
  const groundAt = findGroundY(player.x + PW/2);
  player.y = groundAt - PH - 4;
  player.vx = 0; player.vy = 0; player.onGround = false;
  player.hp = CONFIG.playerMaxHp;
  game.invincibleTimer = 2.5;
}
function waveClear() {
  game.state = 'waveClear'; sfxWaveClear();
  const agi = CONFIG.waveAgiBurn(game.wave), x1x = CONFIG.waveX1xMint(game.wave);
  showOverlay(`WAVE ${game.wave} CLEARED!`, `🔥 Burn ${agi} AGI → Mint ${x1x} X1X\n\nScore: ${game.score.toLocaleString()}`, 'claim');
  if (ui.claimBtn) ui.claimBtn.textContent = `🔥 Claim ${x1x} X1X`;
}
async function claimAndNext() {
  const agi = CONFIG.waveAgiBurn(game.wave), x1x = CONFIG.waveX1xMint(game.wave);
  // Try on-chain claim
  if (wallet?.publicKey && CONFIG.mode === 'live') {
    if (ui.claimBtn) { ui.claimBtn.textContent = '🔥 Burning AGI...'; ui.claimBtn.disabled = true; }
    const success = await claimOnChain(game.wave);
    if (ui.claimBtn) ui.claimBtn.disabled = false;
    if (!success) {
      if (ui.claimBtn) ui.claimBtn.textContent = `🔥 Retry Claim ${x1x} X1X`;
      return; // Don't advance wave if claim failed
    }
  }
  game.totalAgiBurned += agi; game.totalX1xMinted += x1x; game.wave++;
  game.spawnInterval = Math.max(0.4, CONFIG.spawnInterval - game.wave * 0.1);
  game.killTarget = 35 + game.wave * 8; game.kills = 0;
  game.enemiesSpawned = 0; game.allSpawned = false; game.spawnTimer = 1.5;
  game.cameraX = 0;
  player.vx = 0; player.vy = 0; game.invincibleTimer = 2.0;
  level = buildLevel(game.wave);
  player.x = 16;
  player.y = findGroundY(player.x + PW/2) - PH;
  bullets = []; enemies = []; pickups = []; damageNumbers = []; trails = []; boss = null;
  const levelNames2 = ['', 'ALIEN JUNGLE', 'UNDERGROUND CAVERNS', 'FORTRESS INTERIOR', 'CORRUPTED RUINS', 'HIVEMIND CORE'];
  const lvlName2 = levelNames2[level.lvl] || `LEVEL ${level.lvl}`;
  hideOverlay(); setStatus(`Wave ${game.wave} — ${lvlName2} — ${CONFIG.waveAgiBurn(game.wave)} AGI → ${CONFIG.waveX1xMint(game.wave)} X1X`);
  setMusicLevel(level.lvl); setMusicIntensity('normal'); startMusic();
  updateHUD(); game.state = 'playing';
}

// ── Particles ──
function spawnBurst(wx, wy, n, colors) {
  const room = 120 - particles.length; // hard cap at 120 particles
  const count = Math.min(n, Math.max(0, room));
  for (let i = 0; i < count; i++) {
    const a = Math.random()*Math.PI*2, spd = 30+Math.random()*110;
    particles.push({ x:wx, y:wy, vx:Math.cos(a)*spd, vy:Math.sin(a)*spd-60,
      life:0.15+Math.random()*0.5, maxLife:0.15+Math.random()*0.5,
      color:colors[Math.random()*colors.length|0], size:1.5+Math.random()*3 });
  }
}
function spawnDmgNum(wx, wy, text, color) { damageNumbers.push({ x:wx, y:wy, text, color, life:0.9, maxLife:0.9 }); }

// ── Neon trail system ──
function addTrail(wx, wy, color, size, life) {
  if (trails.length < 80) trails.push({ x:wx, y:wy, color, size: size||2, life: life||0.3, maxLife: life||0.3 });
}
function updateTrails(dt) {
  for (const t of trails) t.life -= dt;
  trails = trails.filter(t => t.life > 0);
}

// ═══════════════════════════════════════════════
//  BOSS SYSTEM — SNES-Style Multi-Phase Boss
//  SNES-style boss — one big creature, always hittable,
//  SNES-style boss — one big creature, always hittable, fun patterns
// ═══════════════════════════════════════════════

const BOSS_INTRO_NONE = 0, BOSS_INTRO_SCROLL = 1, BOSS_INTRO_RUMBLE = 2, BOSS_INTRO_EMERGE = 3, BOSS_INTRO_ROAR = 4, BOSS_INTRO_DONE = 5;

function spawnBoss() {
  const maxCam = level.width - W;
  boss = {
    // Position — right side of screen, facing left
    x: maxCam + W * 0.72,   // world X (center of body)
    baseX: maxCam + W * 0.72,
    y: GROUND_Y,             // feet on ground
    w: 180, h: 280,          // bounding box

    hp: 60 + game.wave * 15,
    maxHp: 60 + game.wave * 15,
    phase: 1,  // 1=normal, 2=angry(50%), 3=rage(25%)
    defeated: false,

    // Intro
    intro: BOSS_INTRO_SCROLL,
    introTimer: 0,
    emergeProgress: 0,
    hiveChunks: [],
    hiveCracks: 0,
    _showTitle: false,

    // Animation
    anim: 0,
    breathe: 0,
    mouthOpen: 0,
    roarTimer: 0,
    flashTimer: 0,
    eyeGlow: 0,
    deathTimer: 0,

    // Attacks
    attackTimer: 2.5,
    attackIdx: 0,
    lungeOffset: 0,  // how far boss lunges left
    slamY: 0,        // vertical slam offset

    // Movement
    moveTimer: 0,
    moveDir: 0,      // -1 = moving left (toward player), 1 = retreating
  };

  // Teleport player to boss arena
  player.x = maxCam + 120;
  player.y = findGroundY(player.x + PW / 2) - PH;
  player.vx = 0; player.vy = 0;

  game.bossIntro = true;
  setStatus('');
  playSFX('bossWarn');
  setMusicIntensity('boss');

  // Pre-boss pickups — give player a weapon upgrade and health before the fight
  const pickupX = player.x + 60;
  const pickupY = findGroundY(pickupX) - 30;
  const weapons = ['spread','rapid','laser'];
  pickups.push({ x: pickupX, y: pickupY, type: weapons[Math.floor(Math.random()*3)], w:18, h:18, life:30 });
  pickups.push({ x: pickupX + 40, y: pickupY, type: 'life', w:18, h:18, life:30 });
}

// ── Boss Intro ──
function updateBossIntro(dt) {
  if (!boss || boss.intro === BOSS_INTRO_DONE) return false;
  const b = boss;
  b.introTimer += dt;

  switch (b.intro) {
    case BOSS_INTRO_SCROLL: {
      const targetCam = Math.max(0, Math.min(b.baseX - W * 0.5, level.width - W));
      game.cameraX += (targetCam - game.cameraX) * 2.5 * dt;
      if (Math.abs(game.cameraX - targetCam) < 2 || b.introTimer > 2) {
        game.cameraX = targetCam;
        b.intro = BOSS_INTRO_RUMBLE;
        b.introTimer = 0;
      }
      return true;
    }
    case BOSS_INTRO_RUMBLE: {
      game.shakeTimer = 0.1;
      game.shakeIntensity = Math.min(b.introTimer * 4, 8);
      if (b.introTimer > 1.2) {
        b.intro = BOSS_INTRO_EMERGE;
        b.introTimer = 0;
        screenShake(12, 1.0);
        sfxExplosion();
        // Debris from right edge
        for (let i = 0; i < 15; i++) {
          b.hiveChunks.push({
            x: W - 50 + Math.random() * 80, y: GROUND_Y - 50 - Math.random() * 300,
            vx: -200 - Math.random() * 250, vy: -80 - Math.random() * 150,
            rot: Math.random() * 6.28, rotV: (Math.random() - 0.5) * 8,
            size: 6 + Math.random() * 18, life: 1.5 + Math.random(),
            color: ['#4a3a28','#3a2a18','#5a4a30','#2a1a10'][i % 4],
          });
        }
      }
      return true;
    }
    case BOSS_INTRO_EMERGE: {
      b.emergeProgress = Math.min(b.introTimer / 1.5, 1);
      if (b.introTimer < 1.2) { game.shakeTimer = 0.1; game.shakeIntensity = 3 * (1 - b.emergeProgress); }
      // Update debris
      for (const c of b.hiveChunks) { c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 400 * dt; c.rot += c.rotV * dt; c.life -= dt; }
      b.hiveChunks = b.hiveChunks.filter(c => c.life > 0);
      if (b.emergeProgress >= 1) {
        b.intro = BOSS_INTRO_ROAR;
        b.introTimer = 0;
        b.roarTimer = 1.5;
        screenShake(8, 0.6);
        playSFX('bossWarn');
      }
      return true;
    }
    case BOSS_INTRO_ROAR: {
      b.roarTimer -= dt;
      b.mouthOpen = Math.min(1, (1.5 - b.roarTimer) * 2.5);
      b.anim += dt;
      b._showTitle = true;
      if (b.roarTimer <= 0) {
        b.intro = BOSS_INTRO_DONE;
        b.mouthOpen = 0;
        b._showTitle = false;
        game.bossIntro = false;
        setStatus('⚠️ FIGHT! ⚠️');
      }
      return true;
    }
  }
  return false;
}

// ── Boss Update ──
function updateBoss(dt) {
  if (!boss || boss.defeated) return;
  const b = boss;
  if (b.intro !== BOSS_INTRO_DONE) { updateBossIntro(dt); return; }

  b.anim += dt;
  b.breathe = Math.sin(b.anim * 1.5) * (b.phase === 3 ? 15 : b.phase === 2 ? 10 : 5);
  b.eyeGlow = 0.5 + 0.5 * Math.sin(b.anim * 4);
  if (b.flashTimer > 0) b.flashTimer -= dt;
  if (b.roarTimer > 0) { b.roarTimer -= dt; } else { b.mouthOpen = Math.max(0, b.mouthOpen - dt * 3); }

  // Phase checks
  const hpPct = b.hp / b.maxHp;
  if (hpPct <= 0.5 && b.phase === 1) {
    b.phase = 2;
    screenShake(6, 0.5); sfxExplosion();
    spawnBurst(b.x, b.y - b.h * 0.5, 25, ['#ff4400','#ffaa00','#44ffff']);
    setStatus('⚠️ WYRM IS ANGRY! ⚠️');
    b.roarTimer = 0.8; b.mouthOpen = 1;
  }
  if (hpPct <= 0.25 && b.phase === 2) {
    b.phase = 3;
    screenShake(10, 0.8); sfxExplosion();
    spawnBurst(b.x, b.y - b.h * 0.5, 35, ['#ff0044','#ff4400','#ffff44']);
    setStatus('💀 WYRM ENRAGED! 💀');
    b.roarTimer = 1.0; b.mouthOpen = 1;
  }

  // ── MOVEMENT — boss sways and lunges, more aggressive per phase ──
  const speed = b.phase === 3 ? 120 : b.phase === 2 ? 80 : 50;
  b.moveTimer += dt;
  // Horizontal sway
  b.x = b.baseX + Math.sin(b.anim * (b.phase === 3 ? 1.5 : 0.8)) * (b.phase === 3 ? 60 : 30);
  // Vertical bob
  b.y = GROUND_Y + Math.sin(b.anim * 1.2) * 6;
  // Lunge recovery
  if (b.lungeOffset < 0) b.lungeOffset = Math.min(0, b.lungeOffset + 150 * dt);
  if (b.slamY > 0) b.slamY = Math.max(0, b.slamY - 200 * dt);

  // Camera soft-lock
  const targetCam = Math.max(0, Math.min(b.baseX - W * 0.45, level.width - W));
  game.cameraX += (targetCam - game.cameraX) * 3 * dt;

  // ── ATTACKS ──
  b.attackTimer -= dt;
  if (b.attackTimer <= 0) {
    bossAttack(b);
  }

  // Body collision
  const bx = b.x + b.lungeOffset;
  const by = b.y - b.h + b.breathe;
  if (game.invincibleTimer <= 0 && boxHit(player.x, player.y, PW, PH, bx - b.w/2, by, b.w, b.h)) {
    playerHit(2);
  }

  // Rage trail
  if (b.phase >= 2 && Math.random() < 0.1 && trails.length < 50) {
    addTrail(bx + (Math.random()-0.5)*b.w, by + Math.random()*b.h, b.phase===3?'#ff2244':'#ff8844', 3, 0.3);
  }
}

function getBossBodyBox(b) {
  const bx = b.x + b.lungeOffset;
  return { x: bx - b.w/2, y: b.y - b.h + b.breathe, w: b.w, h: b.h };
}

// ── Attacks ──
function bossAttack(b) {
  const cx = b.x + b.lungeOffset;
  const headY = b.y - b.h + 50 + b.breathe;
  const p = b.phase;
  const patterns = p === 1 ? 4 : p === 2 ? 6 : 7;
  b.attackIdx = (b.attackIdx + 1) % patterns;

  switch (b.attackIdx) {
    case 0: { // Aimed triple shot
      b.mouthOpen = 1; b.roarTimer = 0.4;
      for (let i = 0; i < (p >= 2 ? 5 : 3); i++) {
        setTimeout(() => {
          if (!boss || boss.defeated) return;
          const dx = player.x - cx, dy = player.y - headY;
          const len = Math.sqrt(dx*dx+dy*dy)||1;
          const spd = p === 3 ? 240 : 180;
          bullets.push({ x:cx-40, y:headY, vx:(dx/len)*spd, vy:(dy/len)*spd, w:8, h:8, enemy:true, life:4, type:'boss' });
          playSFX('shoot', 0.3);
        }, i * 150);
      }
      b.attackTimer = p === 3 ? 1.5 : 2.2;
      break;
    }
    case 1: { // Ground slam — boss stomps, shockwave
      screenShake(6, 0.4); sfxExplosion();
      b.slamY = 30; // visual stomp
      spawnBurst(cx - 40, b.y, 15, ['#ff4400','#ffaa00','#8B6914']);
      for (let i = 0; i < 8; i++) {
        setTimeout(() => {
          if (!boss || boss.defeated) return;
          bullets.push({ x: cx - 60 - i*50, y: GROUND_Y-12, vx: -200, vy: 0, w:14, h:14, enemy:true, life:2.5, type:'shockwave' });
        }, i * 70);
      }
      b.attackTimer = p === 3 ? 1.8 : 2.5;
      break;
    }
    case 2: { // Lunge — boss charges left toward player
      b.lungeOffset = -(p === 3 ? 250 : 150);
      screenShake(8, 0.5); sfxExplosion();
      b.mouthOpen = 1; b.roarTimer = 0.5;
      // Check hit after brief delay
      setTimeout(() => {
        if (!boss || boss.defeated) return;
        const bb = getBossBodyBox(boss);
        if (game.invincibleTimer <= 0 && boxHit(player.x, player.y, PW, PH, bb.x-30, bb.y, bb.w+60, bb.h)) {
          playerHit(2);
        }
      }, 200);
      b.attackTimer = p === 3 ? 2.0 : 3.0;
      break;
    }
    case 3: { // Spawn minions — spread across arena
      b.roarTimer = 0.5; b.mouthOpen = 1;
      // Runner from right
      const rx = game.cameraX + W - 50;
      enemies.push({ x:rx, y:findGroundY(rx)-20, w:22, h:22, vx:-80, vy:0, type:'runner', hp:1, maxHp:1, shootTimer:1.5, alive:true, flash:0, anim:0 });
      // Soldier from left (behind)
      const lx = game.cameraX + 40;
      enemies.push({ x:lx, y:findGroundY(lx)-28, w:26, h:28, vx:60, vy:0, type:'soldier', hp:2, maxHp:2, shootTimer:1, alive:true, flash:0, anim:0 });
      // Flyer from above
      enemies.push({ x:game.cameraX+W*0.4, y:30, w:28, h:24, vx:50, vy:20, type:'flyer', hp:1, maxHp:1, shootTimer:1.5, alive:true, flash:0, anim:0 });
      b.attackTimer = p === 3 ? 2.5 : 3.5;
      break;
    }
    case 4: { // Spread burst — fan of projectiles
      b.mouthOpen = 1; b.roarTimer = 0.3;
      const count = p === 3 ? 12 : 8;
      for (let i = 0; i < count; i++) {
        const ang = Math.PI * 0.6 + (Math.PI * 0.8) * (i / (count-1));
        bullets.push({ x:cx-40, y:headY+20, vx:Math.cos(ang)*140, vy:Math.sin(ang)*140, w:7, h:7, enemy:true, life:3, type:'boss' });
      }
      playSFX('explode', 0.5);
      b.attackTimer = 2.0;
      break;
    }
    case 5: { // Rapid fire tracking — phase 2+
      b.mouthOpen = 1; b.roarTimer = 1.0;
      for (let i = 0; i < 8; i++) {
        setTimeout(() => {
          if (!boss || boss.defeated) return;
          const dx = player.x - cx + (Math.random()-0.5)*40;
          const dy = player.y - headY + (Math.random()-0.5)*30;
          const len = Math.sqrt(dx*dx+dy*dy)||1;
          bullets.push({ x:cx-40, y:headY, vx:(dx/len)*220, vy:(dy/len)*220, w:7, h:7, enemy:true, life:3, type:'boss' });
          playSFX('shoot', 0.2);
        }, i * 100);
      }
      b.attackTimer = 2.0;
      break;
    }
    case 6: { // Rage combo — lunge + slam + burst (phase 3 only)
      b.lungeOffset = -200;
      screenShake(10, 0.6); b.mouthOpen = 1; b.roarTimer = 0.8;
      setTimeout(() => {
        if (!boss || boss.defeated) return;
        // Shockwave both directions
        for (let dir = -1; dir <= 1; dir += 2) {
          for (let i = 0; i < 6; i++) {
            setTimeout(() => {
              if (!boss || boss.defeated) return;
              bullets.push({ x:boss.x+boss.lungeOffset + dir*(40+i*50), y:GROUND_Y-12, vx:dir*180, vy:0, w:14, h:14, enemy:true, life:2.5, type:'shockwave' });
            }, i * 60);
          }
        }
        sfxExplosion(); screenShake(8, 0.4);
        // Also spawn a flyer
        enemies.push({ x:game.cameraX+W*0.5, y:20, w:28, h:24, vx:-40, vy:25, type:'flyer', hp:1, maxHp:1, shootTimer:1, alive:true, flash:0, anim:0 });
      }, 400);
      b.attackTimer = 2.5;
      break;
    }
  }
}

function updateBossAttackAnim(b, dt) { /* handled inline now */ }

// ── Hit Boss — ONE hitbox, always damageable ──
function hitBoss(dmg, bx, by) {
  if (!boss || boss.defeated) return;
  const b = boss;
  b.hp -= dmg;
  b.flashTimer = 0.1;
  sfxHit();
  spawnBurst(bx, by, 4, ['#ff44ff','#44ffff','#ffff44']);
  spawnDmgNum(bx, by, `-${dmg}`, '#ff4444');

  if (b.hp <= 0) bossDeath(b);
}

function bossDeath(b) {
  b.defeated = true;
  b.deathTimer = 3.0;
  game.score += 5000;
  setStatus('🏆 WYRM DEFEATED!');
  screenShake(12, 1.5);
  for (let i = 0; i < 20; i++) {
    setTimeout(() => {
      if (!boss) return;
      const ex = b.x + (Math.random()-0.5)*250;
      const ey = b.y - Math.random()*b.h;
      spawnBurst(ex, ey, 15, ['#ff2244','#ff8800','#ffff44','#44ffff','#ff44ff','#fff']);
      sfxExplosion();
      screenShake(5, 0.2);
    }, i * 140);
  }
  setTimeout(() => { boss = null; waveClear(); }, 3200);
  spawnDmgNum(b.x, b.y - b.h * 0.5, '+5000', '#ffff44');
  updateHUD();
}

// ── Draw Boss — Jungle Wyrm ──
function drawBoss() {
  if (!boss) return;
  const b = boss;
  const t = performance.now() / 1000;
  const emerge = b.emergeProgress || 0;
  const cx = b.x + (b.lungeOffset || 0) - game.cameraX;  // screen X
  const baseY = b.y + (b.slamY || 0);
  const topY = baseY - b.h * (emerge < 1 ? emerge : 1);
  const f = b.flashTimer > 0;
  const rage = b.phase === 3;
  const angry = b.phase >= 2;
  const s = 4; // pixel scale
  const breathe = b.breathe || 0;

  // Debris during intro
  for (const c of b.hiveChunks) {
    if (c.life <= 0) continue;
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
    ctx.fillStyle = c.color; ctx.fillRect(-c.size/2, -c.size/2, c.size, c.size);
    ctx.restore();
  }

  if (emerge < 0.05 && b.intro < BOSS_INTRO_EMERGE) return;

  // Clip to emergence
  ctx.save();
  if (emerge < 1) { ctx.beginPath(); ctx.rect(0, topY - 20, W, b.h + 40); ctx.clip(); }

  // ── RAGE AURA ──
  if (angry && !f) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    ctx.fillStyle = `rgba(${rage?255:200},${rage?0:60},0,${(0.04*pulse).toFixed(3)})`;
    ctx.fillRect(cx - 150, topY - 30, 300, b.h + 60);
  }

  // ── TAIL (behind body, extends right off screen) ──
  const tailY = baseY - 60 + breathe;
  ctx.fillStyle = f ? '#fff' : rage ? '#882200' : angry ? '#664422' : '#445533';
  // Tail segments getting smaller toward the right
  for (let i = 0; i < 5; i++) {
    const tx = cx + 60 + i * 40;
    const ty = tailY + Math.sin(t * 2 + i * 0.8) * (8 + i * 3);
    const tw = 50 - i * 6;
    const th = 40 - i * 5;
    ctx.fillRect(tx, ty, tw, th);
  }
  // Tail spine ridges
  ctx.fillStyle = f ? '#fff' : rage ? '#aa4400' : '#556644';
  for (let i = 0; i < 4; i++) {
    const tx = cx + 70 + i * 40;
    const ty = tailY - 8 + Math.sin(t * 2 + i * 0.8) * (8 + i * 3);
    ctx.fillRect(tx + 5, ty, s*3, s*2);
  }

  // ── BODY — massive serpent torso ──
  const bodyW = 140, bodyH = 180;
  const bodyX = cx - bodyW/2, bodyY = topY + 70 + breathe;
  const hi = f?'#fff': rage?'#cc3300': angry?'#886633':'#557744';
  const mid = f?'#fff': rage?'#992200': angry?'#664422':'#445533';
  const shd = f?'#fff': rage?'#661100': angry?'#442211':'#334422';
  ctx.fillStyle = mid;
  ctx.fillRect(bodyX + 10, bodyY, bodyW - 20, bodyH);
  ctx.fillRect(bodyX, bodyY + 20, bodyW, bodyH - 40);
  ctx.fillStyle = hi;
  ctx.fillRect(bodyX + 15, bodyY, bodyW - 30, 25);
  ctx.fillRect(bodyX + 5, bodyY + 12, bodyW - 10, 18);
  ctx.fillStyle = shd;
  ctx.fillRect(bodyX + 5, bodyY + bodyH - 30, bodyW - 10, 25);
  // Belly scales
  if (!f) {
    ctx.fillStyle = rage ? '#bb5500' : angry ? '#997744' : '#668855';
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 3; col++) {
        ctx.fillRect(bodyX + 25 + col * 35, bodyY + 40 + row * 35, 20, 15);
      }
    }
  }
  // Spine ridges on top
  if (!f) {
    ctx.fillStyle = rage ? '#dd5500' : angry ? '#887744' : '#669955';
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(cx - 8 + (i-2)*6, bodyY - 10 - i%2*5, s*3, s*3 + i%2*s);
    }
  }

  // ── LEGS (small, dinosaur-like) ──
  const legOff = Math.sin(t * (rage?2.5:1.5)) * 5;
  ctx.fillStyle = f ? '#fff' : mid;
  ctx.fillRect(cx - 50, baseY - 50 + legOff, s*6, 50);
  ctx.fillRect(cx + 20, baseY - 50 - legOff, s*6, 50);
  ctx.fillStyle = f ? '#fff' : shd;
  ctx.fillRect(cx - 55, baseY - 4 + legOff, s*8, s*2);
  ctx.fillRect(cx + 15, baseY - 4 - legOff, s*8, s*2);

  // ── HEAD — massive, facing LEFT ──
  const headW = 120, headH = 90;
  const headX = cx - headW + 20, headY = topY + breathe;
  ctx.fillStyle = f ? '#fff' : hi;
  ctx.fillRect(headX + 12, headY, headW - 24, headH);
  ctx.fillRect(headX, headY + 15, headW, headH - 25);
  ctx.fillStyle = f ? '#fff' : mid;
  ctx.fillRect(headX + 5, headY + headH - 20, headW - 10, 20);
  // Snout — extends left
  ctx.fillStyle = f ? '#fff' : hi;
  ctx.fillRect(headX - 30, headY + 25, 45, 45);
  ctx.fillStyle = f ? '#fff' : mid;
  ctx.fillRect(headX - 25, headY + 30, 35, 35);
  // Nostrils
  if (!f) {
    ctx.fillStyle = '#110800';
    ctx.fillRect(headX - 22, headY + 35, s*2, s*2);
    ctx.fillRect(headX - 22, headY + 48, s*2, s*2);
  }

  // ── HORNS ──
  ctx.fillStyle = f ? '#fff' : '#ccbb88';
  ctx.fillRect(headX + headW - 30, headY - s*8, s*3, s*9);
  ctx.fillRect(headX + headW - 50, headY - s*6, s*3, s*7);
  ctx.fillRect(headX + headW - 10, headY - s*10, s*3, s*11);

  // ── EYES — fierce, glowing ──
  const eyeColor = rage ? '#ff0000' : angry ? '#ff6600' : '#ffaa00';
  ctx.fillStyle = f ? '#fff' : eyeColor;
  ctx.fillRect(headX + 15, headY + 20, s*7, s*5);
  // Pupil — slit
  ctx.fillStyle = '#000';
  ctx.fillRect(headX + 20, headY + 22, s*2.5, s*4);
  // Eye shine
  ctx.fillStyle = '#fff';
  ctx.fillRect(headX + 16, headY + 21, s*2, s*2);
  // Second eye (slightly behind)
  ctx.fillStyle = f ? '#fff' : eyeColor;
  ctx.fillRect(headX + 50, headY + 18, s*5, s*4);
  ctx.fillStyle = '#000';
  ctx.fillRect(headX + 53, headY + 19, s*2, s*3.5);

  // ── HEAVY BROW ──
  ctx.fillStyle = f ? '#fff' : '#110800';
  ctx.fillRect(headX + 10, headY + 15, 55, s*2.5);

  // ── MOUTH — toothy jaw ──
  const mOpen = (b.mouthOpen || 0) * 25;
  // Upper jaw
  ctx.fillStyle = '#0a0400';
  ctx.fillRect(headX - 25, headY + headH - 15, headW + 10, 8 + mOpen/2);
  // Lower jaw drops
  ctx.fillRect(headX - 25, headY + headH - 8 + mOpen/2, headW + 10, 8 + mOpen/2);
  // Teeth — top
  ctx.fillStyle = '#eeeecc';
  for (let i = 0; i < 8; i++) ctx.fillRect(headX - 20 + i * 14, headY + headH - 15, s*2, s*2.5 + (i%2)*s);
  // Teeth — bottom (visible when mouth open)
  if (mOpen > 3) {
    for (let i = 0; i < 8; i++) ctx.fillRect(headX - 20 + i * 14, headY + headH - 8 + mOpen - s*2, s*2, s*2.5);
  }

  ctx.restore(); // pop emergence clip

  // ── HP BAR — top of screen ──
  const barW = 400, barX = W/2 - 200, barY = 20;
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.fillRect(barX - 4, barY - 4, barW + 8, 22);
  const hpFrac = Math.max(0, b.hp / b.maxHp);
  const hpCol = hpFrac > 0.5 ? '#44ff44' : hpFrac > 0.25 ? '#ffaa00' : '#ff3333';
  ctx.fillStyle = hpCol;
  ctx.fillRect(barX, barY, barW * hpFrac, 14);
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1; ctx.strokeRect(barX, barY, barW, 14);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(rage ? '💀 JUNGLE WYRM [ENRAGED]' : angry ? '⚡ JUNGLE WYRM [ANGRY]' : '🐉 JUNGLE WYRM', W/2, barY - 6);
  ctx.textAlign = 'left';

  // ── TITLE CARD ──
  if (b._showTitle) {
    const titleAlpha = Math.min(1, (1.5 - (b.roarTimer||0)) * 2);
    ctx.fillStyle = `rgba(0,0,0,${(0.6*titleAlpha).toFixed(2)})`;
    ctx.fillRect(0, H*0.32, W, 120);
    ctx.fillStyle = `rgba(255,68,102,${(0.8*titleAlpha).toFixed(2)})`;
    ctx.fillRect(0, H*0.32, W, 3); ctx.fillRect(0, H*0.32+117, W, 3);
    ctx.font = 'bold 14px "Press Start 2P", monospace';
    ctx.fillStyle = `rgba(255,68,68,${titleAlpha.toFixed(2)})`;
    ctx.textAlign = 'center';
    ctx.fillText('⚠️  WARNING  ⚠️', W/2, H*0.32+30);
    ctx.font = 'bold 28px "Press Start 2P", monospace';
    ctx.fillStyle = `rgba(255,255,255,${titleAlpha.toFixed(2)})`;
    ctx.fillText('JUNGLE WYRM', W/2, H*0.32+72);
    ctx.font = '10px "Press Start 2P", monospace';
    ctx.fillStyle = `rgba(255,170,68,${(titleAlpha*0.8).toFixed(2)})`;
    ctx.fillText('TERROR OF THE CANOPY', W/2, H*0.32+100);
    ctx.textAlign = 'left';
  }

  if (b.defeated && b.deathTimer > 0) b.deathTimer -= 1/60;
}

// ── Enemies ──
// Find the ground surface Y at a given world X position
// Scans from the top down to find the first solid tile
function findGroundY(wx) {
  const c = Math.floor(wx / T);
  if (c < 0 || c >= level.cols) return GROUND_Y;
  for (let r = 0; r < level.rows; r++) {
    const tile = level.grid[r][c];
    if (tile !== TILE_EMPTY && tile !== TILE_VINE) {
      return r * T;
    }
  }
  return GROUND_Y;
}

function spawnEnemy() {
  if (game.allSpawned) return;
  game.enemiesSpawned++;
  if (game.enemiesSpawned >= game.killTarget) game.allSpawned = true;
  const roll = Math.random();
  let type = roll<0.35?'runner': roll<0.6?'soldier': roll<0.8?'flyer':'heavy';
  // 65% right, 20% left (behind), 15% above (flyers)
  let sx;
  const spawnRoll = Math.random();
  if (spawnRoll < 0.2 && game.cameraX > 400) {
    sx = game.cameraX - 30; // from the left
  } else {
    sx = game.cameraX + W + 30 + Math.random() * 100;
  }
  if (spawnRoll > 0.85) type = 'flyer'; // force flyer for above attacks
  // Size after type is finalized
  const ew = type==='heavy'?48: type==='soldier'?32: type==='flyer'?32:30;
  const eh = type==='heavy'?48: type==='soldier'?34: type==='flyer'?28:28;
  const G = Math.floor(GROUND_Y / T);
  // Spawn on random tier
  const tierRoll = Math.random();
  let sy;
  if (type === 'flyer') {
    sy = 30 + Math.random()*(GROUND_Y-150);
  } else {
    // All ground enemies: find actual ground at their spawn X
    sy = findGroundY(sx) - eh;
    // If spawning over a pit (no ground), nudge to nearest solid ground
    if (sy > H - eh || sy < 0) sy = GROUND_Y - eh - 2;
  }
  const speed = type==='runner'?110+Math.random()*40: type==='heavy'?30+Math.random()*15: 50+Math.random()*25;
  enemies.push({ x:sx, y:sy, w:ew, h:eh, vx:-speed, vy:0, type,
    hp: type==='heavy'?4: type==='soldier'?2:1,
    maxHp: type==='heavy'?4: type==='soldier'?2:1,
    shootTimer: 1+Math.random()*2,
    alive:true, flash:0, anim:Math.random()*10 });
}
function maybeDropPickup(x, y) {
  // Higher drop rate during boss fights — player needs weapons AND health
  const dropChance = boss ? 0.55 : 0.18;
  if (Math.random() > dropChance) return;
  const r = Math.random();
  const type = boss ? (r<0.2?'spread': r<0.4?'rapid': r<0.55?'laser':'life') :
                       (r<0.25?'spread': r<0.5?'rapid': r<0.7?'laser':'life');
  pickups.push({ x, y, type, w:18, h:18, life:15 });
}

// ════════════════════════════════════════════════
//  UPDATE
// ════════════════════════════════════════════════
function update(dt) {
  if (game.shakeTimer > 0) game.shakeTimer -= dt;
  if (game.state === 'dead') { game.deathTimer -= dt; if (game.deathTimer<=0) respawn(); updateParticles(dt); return; }
  if (game.state !== 'playing') return;

  if (game.invincibleTimer > 0) game.invincibleTimer -= dt;
  if (player.weaponTimer > 0) { player.weaponTimer -= dt; if (player.weaponTimer<=0) { player.weapon='normal'; updateHUD(); } }
  if (player.muzzleFlash > 0) player.muzzleFlash -= dt;

  // Input
  const left = keys['ArrowLeft']||keys['KeyA'];
  const right = keys['ArrowRight']||keys['KeyD'];
  const up = keys['ArrowUp']||keys['KeyW'];
  const down = keys['ArrowDown']||keys['KeyS'];
  const jump = keys['Space']||keys['KeyZ'];
  const shoot = mouseDown||keys['KeyX'];

  player.vx = 0;
  if (left) player.vx = -CONFIG.playerSpeed;
  if (right) player.vx = CONFIG.playerSpeed;
  if (player.vx !== 0) player.legFrame += dt * 12;

  // Aim
  const pcx = player.x - game.cameraX + PW/2;
  const pcy = player.y + PH * 0.35;
  player.aimAngle = Math.atan2(mouseY - pcy, mouseX - pcx);
  player.facingRight = Math.cos(player.aimAngle) >= 0;

  // Vine climbing
  const onVineNow = isVine(player.x + PW/2, player.y + PH/2);
  if (onVineNow && (up || down)) {
    player.onVine = true;
    player.vy = 0;
    if (up) player.y -= 120 * dt;
    if (down) player.y += 120 * dt;
  } else if (!onVineNow) {
    player.onVine = false;
  }

  // Drop through platforms: press S/Down + Jump
  if (dropThroughTimer > 0) dropThroughTimer -= dt;
  if (jump && down && player.onGround) {
    // Check if standing on a platform tile (not solid ground)
    const checkY = player.y + PH + 2;
    const onPlatform = isPlatform(player.x + PW*0.3, checkY) || isPlatform(player.x + PW*0.7, checkY);
    if (onPlatform) {
      dropThroughTimer = 0.25; // ignore platforms briefly
      player.y += 6; // nudge below platform
      player.onGround = false;
    } else {
      // Normal jump from solid ground
      player.vy = CONFIG.jumpVelocity;
      player.onGround = false;
      sfxJump();
    }
  } else if (jump && (player.onGround || player.onVine)) {
    player.vy = CONFIG.jumpVelocity;
    player.onGround = false;
    player.onVine = false;
    sfxJump();
  }

  // Physics (gravity disabled on vine)
  if (!player.onVine) player.vy += CONFIG.gravity * dt;
  // X movement + collision
  player.x += player.vx * dt;
  const xr = tileCollideX(player.x, player.y, PW, PH, player.vx);
  player.x = xr.x;
  // Y movement + collision
  const prevPlayerY = player.y;
  player.y += player.vy * dt;
  const yr = tileCollideY(player.x, player.y, PW, PH, player.vy, prevPlayerY, dropThroughTimer > 0);
  player.y = yr.y; player.vy = yr.vy; player.onGround = yr.onGround;
  if (player.onGround && player.vy >= 0) player.vy = 0;

  // Clamp
  if (player.x < 0) player.x = 0;
  if (player.x > level.width - PW) player.x = level.width - PW;
  if (player.y > H + 60) { playerDie(); return; }

  // Camera — locked during boss intro, soft lock during boss fight
  if (!game.bossIntro) {
    if (boss && boss.intro === BOSS_INTRO_DONE) {
      // Boss fight: camera softly pulled toward boss arena but player can still edge it
      const bossTarget = Math.max(0, Math.min(boss.baseX - W * 0.45, level.width - W));
      const playerTarget = player.x - W * 0.35;
      const camTarget = bossTarget * 0.7 + playerTarget * 0.3; // weighted toward boss
      game.cameraX += (camTarget - game.cameraX) * 4 * dt;
    } else {
      const camTarget = player.x - W * 0.35;
      game.cameraX += (camTarget - game.cameraX) * 5 * dt;
    }
    game.cameraX = Math.max(0, Math.min(game.cameraX, level.width - W));
  }

  // ── Multiplayer: send local state ──
  const mpState = getMP();
  if (mpState?.active && mpState.connected) {
    sendState({
      x: player.x, y: player.y,
      facingRight: player.facingRight,
      legFrame: player.legFrame,
      aimAngle: player.aimAngle,
      shooting: mouseDown || keys['KeyX'],
      muzzleFlash: player.muzzleFlash,
      alive: game.state === 'playing',
      lives: game.lives,
      weapon: player.weapon,
    });
    // Host sends enemy + boss state
    if (mpState.isHost) {
      sendEnemies(enemies);
      if (boss) sendBoss(boss);
    }
  }

  // Shooting
  player.shootTimer -= dt;
  const rates = { normal:0.18, spread:0.25, rapid:0.07, laser:0.3 };
  if (shoot && player.shootTimer <= 0) {
    player.shootTimer = rates[player.weapon] || 0.18;
    player.muzzleFlash = 0.06;
    const cos = Math.cos(player.aimAngle), sin = Math.sin(player.aimAngle);
    const bx = player.x + PW/2 + cos*18, by = player.y + PH*0.35 + sin*18;
    if (player.weapon === 'spread') {
      for (let a = -0.2; a <= 0.201; a += 0.1) {
        const c = Math.cos(player.aimAngle+a), s = Math.sin(player.aimAngle+a);
        bullets.push({ x:bx, y:by, vx:c*CONFIG.bulletSpeed, vy:s*CONFIG.bulletSpeed, w:5, h:3, enemy:false, life:1.5, type:'spread', dmg:1 });
      }
      sfxSpread();
    } else if (player.weapon === 'laser') {
      bullets.push({ x:bx, y:by, vx:cos*CONFIG.bulletSpeed*1.5, vy:sin*CONFIG.bulletSpeed*1.5, w:16, h:2, enemy:false, life:1.2, type:'laser', dmg:3 });
      sfxLaser();
    } else if (player.weapon === 'rapid') {
      const sp = (Math.random()-0.5)*0.08;
      bullets.push({ x:bx, y:by, vx:Math.cos(player.aimAngle+sp)*CONFIG.bulletSpeed*1.2, vy:Math.sin(player.aimAngle+sp)*CONFIG.bulletSpeed*1.2, w:4, h:3, enemy:false, life:1.2, type:'rapid', dmg:1 });
      sfxShoot();
    } else {
      bullets.push({ x:bx, y:by, vx:cos*CONFIG.bulletSpeed, vy:sin*CONFIG.bulletSpeed, w:5, h:3, enemy:false, life:1.5, type:'normal', dmg:1 });
      sfxShoot();
    }
    // Muzzle sparks
    if (particles.length < 120) for (let i = 0; i < 3; i++) particles.push({ x:bx, y:by, vx:cos*(80+Math.random()*60)+(Math.random()-0.5)*30, vy:sin*(80+Math.random()*60)+(Math.random()-0.5)*30, life:0.04+Math.random()*0.06, maxLife:0.08, color:'#ffff44', size:1+Math.random()*2 });

    // Send bullets to co-op partner
    const firedBullets = bullets.filter(b => !b.enemy && !b.remote && b.life > 1.4); // just-created
    if (firedBullets.length > 0 && getMP()?.active) sendBullets(firedBullets);
  }

  // Spawn enemies
  game.spawnTimer -= dt;
  if (game.spawnTimer <= 0 && !game.allSpawned) { spawnEnemy(); game.spawnTimer = game.spawnInterval + (Math.random()-0.5)*0.5; }

  // Bullets
  for (const b of bullets) { b.x += b.vx*dt; b.y += b.vy*dt; if (b.enemy) b.vy += 60*dt; b.life -= dt; }
  // Remove bullets that hit tiles
  bullets = bullets.filter(b => {
    if (b.life <= 0) return false;
    if (b.x < game.cameraX - 60 || b.x > game.cameraX + W + 60 || b.y < -50 || b.y > H + 50) return false;
    // Check tile collision for player bullets (not laser which pierces)
    if (!b.enemy && b.type !== 'laser' && isSolid(b.x, b.y)) {
      spawnBurst(b.x, b.y, 3, ['#888','#aaa']);
      return false;
    }
    if (b.enemy && isSolid(b.x, b.y)) return false;
    return true;
  });

  // Enemies
  for (const e of enemies) {
    if (!e.alive) continue;
    e.anim += dt * 6;
    if (e.flash > 0) e.flash -= dt;
    const distToPlayer = Math.abs(e.x - player.x);
    const dirToPlayer = player.x > e.x ? 1 : -1;

    if (e.type === 'flyer') {
      // Parrot Moltling — flies toward player, swoops, shoots
      const ta = Math.atan2(player.y - e.y, player.x - e.x);
      const chaseSpeed = distToPlayer < 200 ? 1.2 : 0.7;
      e.x += Math.cos(ta)*Math.abs(e.vx)*chaseSpeed*dt;
      e.y += Math.sin(e.anim*2)*35*dt + Math.sin(ta)*30*dt;
      if (e.y > GROUND_Y - e.h) e.y = GROUND_Y - e.h;
      if (e.y < 20) e.y = 20;
      // Flyers shoot too
      e.shootTimer -= dt;
      if (e.shootTimer <= 0 && distToPlayer < 500) {
        e.shootTimer = 1.8 + Math.random()*0.8;
        const dx = player.x-e.x, dy = player.y-e.y, len = Math.sqrt(dx*dx+dy*dy)||1;
        bullets.push({ x:e.x+e.w/2, y:e.y+e.h/2, vx:(dx/len)*150, vy:(dy/len)*150, w:5, h:5, enemy:true, life:3 });
      }
    } else {
      // ALL ground enemies: smart movement + gravity + floor collision
      // Movement AI — always advancing toward player, Contra style
      // Skip movement if stuck against a wall — just shoot instead
      if (e._wallStuck && e._jumpCooldown > 0) {
        e.vx = 0; // hold position, let shooting do the work
      } else if (e.type === 'runner') {
        // Fast chargers — always running toward player
        e.vx = dirToPlayer * (100 + Math.random()*20);
      } else if (e.type === 'heavy') {
        // Slow but relentless — always advancing
        e.vx = dirToPlayer * (40 + Math.random()*15);
      } else if (e.type === 'soldier') {
        // Soldiers strafe but keep advancing
        if (distToPlayer < 150) e.vx = -dirToPlayer * 50; // back up if too close
        else if (distToPlayer > 250) e.vx = dirToPlayer * 60; // close the gap
        else e.vx = Math.sin(e.anim * 2) * 35; // strafe at optimal range
      }

      // Apply horizontal movement
      e.x += e.vx * dt;
      const xr = tileCollideX(e.x, e.y, e.w, e.h, e.vx);
      if (xr.x !== e.x) {
        // Hit a wall
        if (!e._jumpCooldown) e._jumpCooldown = 0;
        if (e._jumpCooldown <= 0 && e._onGround) {
          // Jump over it
          e.vy = CONFIG.jumpVelocity * 0.5;
          e._jumpCooldown = 1.5;
        } else {
          // Can't jump — stop pushing into wall, just hold position and shoot
          e.vx = 0;
          e._wallStuck = true;
        }
      } else {
        e._wallStuck = false;
      }
      e.x = xr.x;
      if (e._jumpCooldown > 0) e._jumpCooldown -= dt;

      // Gravity + floor collision
      e.vy = (e.vy||0) + CONFIG.gravity * dt;
      const ePrevY = e.y;
      e.y += e.vy * dt;
      const yr = tileCollideY(e.x, e.y, e.w, e.h, e.vy, ePrevY, false);
      e.y = yr.y; e.vy = yr.vy;
      e._onGround = yr.onGround;

      // Snap to ground surface — prevent sinking into terrain
      if (yr.onGround && e.vy >= 0) e.vy = 0;

      // Don't walk off edges — only for patrol-style enemies
      if (yr.onGround && e.type !== 'runner') {
        const aheadX = e.vx > 0 ? e.x + e.w + 4 : e.x - 4;
        const belowAhead = isSolidOrPlatform(aheadX, e.y + e.h + 4);
        if (!belowAhead) e.vx = -e.vx;
      }

      // ── Vertical tier jumping — enemies chase player between tiers ──
      const playerAbove = player.y < e.y - 30;
      const playerBelow = player.y > e.y + 30;
      if (!e._tierJumpCooldown) e._tierJumpCooldown = 0;
      e._tierJumpCooldown = Math.max(0, e._tierJumpCooldown - dt);

      if (e._onGround && e._tierJumpCooldown <= 0) {
        if (playerAbove && distToPlayer < 300) {
          // Player is above — jump up to reach their tier
          e.vy = CONFIG.jumpVelocity * 0.85;
          e._tierJumpCooldown = 2.5;
        } else if (playerBelow && distToPlayer < 300) {
          // Player is below — drop down through platform
          // Check if standing on a platform tile (not solid ground)
          const belowTile = isPlatform(e.x + e.w/2, e.y + e.h + 4);
          if (belowTile) {
            e.y += 6; // nudge below platform to fall through
            e._onGround = false;
            e._tierJumpCooldown = 2.0;
          }
        }
      }
    }
    // ALL enemies shoot at player — Contra style, everyone's dangerous
    if (e.type !== 'flyer') {
      e.shootTimer -= dt;
      const shootRange = 700;
      const shootCooldown = e.type==='soldier'? 0.7+Math.random()*0.3 : e.type==='runner'? 1.0+Math.random()*0.4 : 1.2+Math.random()*0.4;
      if (e.shootTimer <= 0 && distToPlayer < shootRange) {
        e.shootTimer = shootCooldown;
        const dx = player.x-e.x, dy = player.y-e.y, len = Math.sqrt(dx*dx+dy*dy)||1;
        const bspd = e.type==='heavy'? 140 : 180;
        bullets.push({ x:e.x+e.w/2, y:e.y+e.h/3, vx:(dx/len)*bspd, vy:(dy/len)*bspd, w:5, h:5, enemy:true, life:3, type:'enemy' });
      }
    }
    // Kill enemies way off screen in either direction
    if (e.x < game.cameraX - 300 || e.x > game.cameraX + W + 300) e.alive = false;
    if (e.y > H + 80) e.alive = false; // fell into pit
    // Ground clamp — find ground BELOW the enemy (not above)
    if (e.type !== 'flyer') {
      const col = Math.floor((e.x + e.w/2) / T);
      if (col >= 0 && col < level.cols) {
        // Scan DOWN from enemy's feet row to find solid ground
        const feetRow = Math.floor((e.y + e.h) / T);
        for (let r = Math.max(0, feetRow - 1); r < level.rows; r++) {
          const tile = level.grid[r]?.[col];
          if (tile && tile !== 0 && tile !== 8 && tile !== 9) { // solid or grass
            const groundY = r * T;
            if (e.y + e.h > groundY) {
              e.y = groundY - e.h;
              e.vy = 0;
              e._onGround = true;
            }
            break;
          }
        }
      }
    }
  }

  // Turrets
  for (const t of level.turrets) {
    if (t.hp <= 0) continue;
    t._timer -= dt;
    if (t._timer <= 0) {
      t._timer = t.cooldown;
      const tGround = findGroundY(t.col * T + T/2);
      const tx = t.col*T+T/2, ty = tGround - T;
      const dx = player.x+PW/2-tx, dy = player.y+PH/2-ty, len = Math.sqrt(dx*dx+dy*dy)||1;
      bullets.push({ x:tx, y:ty, vx:(dx/len)*160, vy:(dy/len)*160, w:6, h:6, enemy:true, life:4, type:'turret' });
    }
  }

  // Bullet → enemy
  for (const b of bullets) {
    if (b.enemy) continue;
    const dmg = b.dmg||1;
    for (const e of enemies) {
      if (!e.alive) continue;
      if (boxHit(b.x-b.w/2, b.y-b.h/2, b.w, b.h, e.x, e.y, e.w, e.h)) {
        e.hp -= dmg; e.flash = 0.08;
        if (b.type !== 'laser') b.life = 0;
        sfxHit(); spawnBurst(b.x, b.y, 3, ['#ffff44','#ff8800']);
        if (e.hp <= 0) {
          e.alive = false; game.kills++;
          const pts = e.type==='heavy'?400: e.type==='soldier'?200: e.type==='flyer'?150:100;
          game.score += pts; sfxKill(); screenShake(3, 0.15);
          spawnBurst(e.x+e.w/2, e.y+e.h/2, 15, ['#ff4444','#ff8800','#ffff00','#fff']);
          spawnDmgNum(e.x+e.w/2, e.y, `+${pts}`, '#44ff88');
          maybeDropPickup(e.x, e.y); updateHUD();
        }
        break;
      }
    }
    // Bullet → turret
    for (const t of level.turrets) {
      if (t.hp <= 0) continue;
      const tGround = findGroundY(t.col * T + T/2);
      const tx = t.col*T, ty = tGround - T*2;
      if (boxHit(b.x-b.w/2, b.y-b.h/2, b.w, b.h, tx, ty, T*2, T*2)) {
        t.hp -= dmg; b.life = 0; sfxHit();
        spawnBurst(tx+T, ty+T, 4, ['#ffaa00','#ff6600']);
        if (t.hp <= 0) { game.score += 300; spawnBurst(tx+T, ty+T, 20, ['#ff4444','#ff8800','#ffff00']); sfxExplosion(); screenShake(5,0.3); spawnDmgNum(tx+T, ty, '+300', '#44ff88'); updateHUD(); }
        break;
      }
    }
  }
  enemies = enemies.filter(e => e.alive);

  // Enemy → player
  if (game.invincibleTimer <= 0) {
    for (const b of bullets) {
      if (!b.enemy) continue;
      if (boxHit(player.x, player.y, PW, PH, b.x-b.w/2, b.y-b.h/2, b.w, b.h)) { b.life=0; playerHit(1); return; }
    }
    for (const e of enemies) {
      if (!e.alive) continue;
      if (boxHit(player.x, player.y, PW, PH, e.x, e.y, e.w, e.h)) { playerHit(1); return; }
    }
  }

  // Pickups — collect by touch OR shooting
  for (let i = pickups.length-1; i >= 0; i--) {
    const p = pickups[i]; p.life -= dt;
    if (p.life <= 0) { pickups.splice(i,1); continue; }
    let collected = boxHit(player.x, player.y, PW, PH, p.x, p.y, p.w, p.h);
    // Bullet hits pickup = collect it
    if (!collected) {
      for (const b of bullets) {
        if (!b.enemy && boxHit(b.x-3, b.y-3, 6, 6, p.x, p.y, p.w, p.h)) {
          b.life = 0; collected = true;
          spawnBurst(p.x+p.w/2, p.y+p.h/2, 6, ['#ffff44','#ffffff']);
          break;
        }
      }
    }
    if (collected) {
      sfxPickup();
      if (p.type === 'life') { game.lives = Math.min(game.lives+1,5); spawnDmgNum(p.x,p.y,'+1 ❤️','#ff4466'); }
      else { player.weapon = p.type; player.weaponTimer = 20; spawnDmgNum(p.x,p.y,p.type.toUpperCase(),'#44ffff'); }
      pickups.splice(i,1); updateHUD();
    }
  }

  updateParticles(dt);
  updateTrails(dt);

  // Player trail (faint neon)
  if (game.state === 'playing' && (player.vx !== 0 || !player.onGround)) {
    const pal = getPalette();
    addTrail(player.x + PW/2, player.y + PH - 2, pal.mid, 2, 0.2);
  }
  // Bullet trails
  for (const b of bullets) {
    if (b.enemy) {
      if (b.type === 'boss') addTrail(b.x, b.y, '#ff2244', 2.5, 0.25);
      else if (b.type === 'shockwave') addTrail(b.x, b.y, '#ff8800', 3, 0.15);
      else if (Math.random()<0.3) addTrail(b.x, b.y, '#ff6600', 1.5, 0.15);
    } else {
      const tc = b.type==='laser'?'#ff2244': b.type==='spread'?'#ff44ff': b.type==='rapid'?'#44ffff':'#ffff44';
      if (Math.random()<0.5) addTrail(b.x, b.y, tc, b.type==='laser'?2:1.5, 0.2);
    }
  }

  for (const d of damageNumbers) { d.y -= 30*dt; d.life -= dt; }
  damageNumbers = damageNumbers.filter(d => d.life > 0);

  // Boss logic
  if (boss && !boss.defeated) {
    updateBoss(dt);
    // Bullet → boss — single hitbox, always hittable
    if (boss && boss.intro === BOSS_INTRO_DONE) {
      const bb = getBossBodyBox(boss);
      for (const b of bullets) {
        if (b.enemy) continue;
        if (boxHit(b.x - b.w/2, b.y - b.h/2, b.w, b.h, bb.x, bb.y, bb.w, bb.h)) {
          const dmg = b.dmg || 1;
          if (b.type !== 'laser') b.life = 0;
          hitBoss(dmg, b.x, b.y);
        }
      }
    }
  }

  // Gravity for lob-type boss bullets
  for (const b of bullets) {
    if (b.gravity) b.vy += b.gravity * dt;
  }

  // Wave clear: kill all enemies → spawn boss → kill boss → clear
  if (game.allSpawned && enemies.length === 0 && !boss) {
    spawnBoss();
  }
  // Boss defeated triggers waveClear via bossDeath setTimeout
}

function updateParticles(dt) {
  for (const p of particles) { p.x += p.vx*dt; p.y += p.vy*dt; p.vy += 180*dt; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
}

// ════════════════════════════════════════════════
//  RENDER
// ════════════════════════════════════════════════
function render() {
  // Fill background BEFORE shake so edges don't flash
  ctx.fillStyle = '#1e1508'; // match dirt color
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (game.shakeTimer > 0) {
    const s = game.shakeIntensity * (game.shakeTimer / 0.4);
    ctx.translate(Math.round((Math.random()-0.5)*s*2), Math.round((Math.random()-0.5)*s*2));
  }

  // ── Sky ──
  const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
  const skies = {
    1: ['#040410','#0a0820','#120e30','#1a1440'],  // Jungle: dark purple
    2: ['#0a0404','#180808','#201010','#2a1208'],  // Caverns: dark red/brown
    3: ['#060810','#0c1018','#141822','#1c2030'],  // Fortress: steel blue
    4: ['#100804','#1a1008','#241810','#302018'],  // Ruins: sunset orange
    5: ['#0c0208','#180410','#240618','#300820'],  // Hivemind: deep red/black
  };
  const sky = skies[level.lvl] || skies[1];
  skyGrad.addColorStop(0, sky[0]);
  skyGrad.addColorStop(0.35, sky[1]);
  skyGrad.addColorStop(0.65, sky[2]);
  skyGrad.addColorStop(1, sky[3]);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);

  // Stars
  const t = performance.now() / 1000;
  for (const s of stars) {
    const sx = ((s.x - game.cameraX * 0.02) % (W + 40)) - 20;
    const alpha = s.br * (0.5 + 0.5 * Math.sin(t * s.spd + s.x));
    ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
    ctx.fillRect(sx, s.y, s.size, s.size);
  }

  // Moons
  const mx = W * 0.72 - game.cameraX * 0.01;
  ctx.fillStyle = '#2a2040'; ctx.beginPath(); ctx.arc(mx, 55, 30, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = '#3a3060'; ctx.beginPath(); ctx.arc(mx, 55, 27, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = '#4a4080'; ctx.beginPath(); ctx.arc(mx-5, 53, 23, 0, Math.PI*2); ctx.fill();
  const mx2 = W * 0.32 - game.cameraX * 0.015;
  ctx.fillStyle = '#302838'; ctx.beginPath(); ctx.arc(mx2, 85, 13, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = '#403848'; ctx.beginPath(); ctx.arc(mx2-2, 84, 11, 0, Math.PI*2); ctx.fill();

  // ── Level-specific parallax background ──
  const bgKey = levelBgMap[level.lvl] || 'jungle';
  const bgImg = bgImages[bgKey];
  if (bgImg && bgImg.complete && bgImg.naturalWidth) {
    const jw = bgImg.naturalWidth, jh = bgImg.naturalHeight;
    const scale = H / jh, dw = jw * scale;
    const off = -(game.cameraX * 0.25) % dw;
    ctx.globalAlpha = 0.55;
    for (let x = off - dw; x < W + dw; x += dw) ctx.drawImage(bgImg, x, 0, dw, H);
    ctx.globalAlpha = 1;
  }

  // ── Decorative vines (behind tiles) ──
  for (const v of level.decorVines) {
    const vx = v.col * T - game.cameraX;
    if (vx < -20 || vx > W + 20) continue;
    ctx.fillStyle = '#1a4a1a';
    ctx.fillRect(vx + 6, v.row * T, 3, v.len * T);
    ctx.fillStyle = '#2a6a2a';
    ctx.fillRect(vx + 7, v.row * T, 1, v.len * T);
    // Leaves
    ctx.fillStyle = '#3a8a3a';
    for (let i = 1; i < v.len; i += 2) {
      ctx.fillRect(vx + 2, v.row*T + i*T + 4, 5, 3);
      ctx.fillRect(vx + 9, v.row*T + i*T + 10, 5, 3);
    }
  }

  // ── Jungle foreground decoration — trees on ground, bushes on all tiers ──
  const G = Math.floor(GROUND_Y / T);
  const groundY = G * T;
  const tier2Y = (G - 4) * T;
  const tier3Y = (G - 8) * T;

  // Large trees — rooted on ground, canopy reaches up past tier 2
  for (const treeCol of [15, 95, 175, 260, 350, 445, 540, 630, 725, 810]) {
    const tx = treeCol * T - game.cameraX;
    if (tx < -100 || tx > W + 100) continue;
    // Trunk — tall, reaches from ground up through tier 2
    ctx.fillStyle = '#1a2a08';
    ctx.fillRect(tx + 6, groundY - 140, 14, 140);
    ctx.fillStyle = '#223310';
    ctx.fillRect(tx + 8, groundY - 140, 10, 140);
    // Canopy — big layered pixel foliage around tier 2/3 height
    ctx.fillStyle = 'rgba(20,60,15,0.55)';
    ctx.fillRect(tx - 28, groundY - 180, 82, 50);
    ctx.fillStyle = 'rgba(25,70,18,0.45)';
    ctx.fillRect(tx - 20, groundY - 200, 66, 40);
    ctx.fillStyle = 'rgba(30,80,20,0.35)';
    ctx.fillRect(tx - 12, groundY - 210, 50, 30);
  }

  // Medium trees — on tier 2 shelves (shorter, growing from platform)
  for (const treeCol of [55, 180, 340, 490, 620, 760]) {
    const tx = treeCol * T - game.cameraX;
    if (tx < -80 || tx > W + 80) continue;
    ctx.fillStyle = '#1a2a08';
    ctx.fillRect(tx + 5, tier2Y - 60, 10, 60);
    ctx.fillStyle = 'rgba(22,65,16,0.5)';
    ctx.fillRect(tx - 12, tier2Y - 85, 46, 30);
    ctx.fillStyle = 'rgba(28,75,20,0.4)';
    ctx.fillRect(tx - 6, tier2Y - 95, 34, 20);
  }

  // Bushes on ground — scattered between trees
  for (const bushCol of [8, 35, 70, 110, 145, 210, 280, 310, 395, 430, 510, 570, 605, 670, 695, 770, 835]) {
    const bx = bushCol * T - game.cameraX;
    if (bx < -30 || bx > W + 30) continue;
    ctx.fillStyle = 'rgba(25,70,20,0.5)';
    ctx.fillRect(bx, groundY - 12, 18, 12);
    ctx.fillRect(bx + 6, groundY - 18, 12, 8);
    ctx.fillStyle = 'rgba(35,90,25,0.4)';
    ctx.fillRect(bx + 3, groundY - 15, 12, 8);
  }

  // Bushes on tier 2 — smaller plants growing on platforms
  for (const bushCol of [48, 160, 200, 330, 380, 470, 560, 600, 700, 780]) {
    const bx = bushCol * T - game.cameraX;
    if (bx < -25 || bx > W + 25) continue;
    ctx.fillStyle = 'rgba(28,75,22,0.45)';
    ctx.fillRect(bx, tier2Y - 10, 14, 10);
    ctx.fillRect(bx + 4, tier2Y - 15, 10, 7);
  }

  // Small ferns on tier 3
  for (const fernCol of [90, 210, 340, 460, 580, 710]) {
    const fx = fernCol * T - game.cameraX;
    if (fx < -20 || fx > W + 20) continue;
    ctx.fillStyle = 'rgba(30,85,25,0.4)';
    ctx.fillRect(fx, tier3Y - 8, 12, 8);
    ctx.fillRect(fx + 3, tier3Y - 13, 8, 6);
  }

  // ── Shelf visual fill — single dirt-colored rect per shelf (perf-friendly) ──
  // Uses a tiled pattern from the dirt tile texture
  if (level.shelves) {
    for (const sh of level.shelves) {
      const shx = Math.floor(sh.col * T - game.cameraX);
      const shw = sh.width * T + 1;
      if (shx + shw < 0 || shx > W) continue;
      const gRow = Math.floor(GROUND_Y / T);
      const sy = Math.floor((sh.row + 1) * T);
      const sHeight = (gRow - sh.row - 1) * T;
      // Draw as pattern using the dirt tile
      ctx.save();
      if (!ctx._dirtPattern) {
        const pc = document.createElement('canvas');
        pc.width = T; pc.height = T;
        pc.getContext('2d').drawImage(tileCanvas, TILE_BASE * 1, 0, TILE_BASE, TILE_BASE, 0, 0, T, T);
        ctx._dirtPattern = ctx.createPattern(pc, 'repeat');
      }
      ctx.fillStyle = ctx._dirtPattern;
      ctx.fillRect(shx, sy, shw, sHeight);
      ctx.restore();
    }
  }

  // ── Tiles ──
  const startCol = Math.max(0, Math.floor(game.cameraX / T) - 1);
  const endCol = Math.min(level.cols, Math.ceil((game.cameraX + W) / T) + 1);
  for (let r = 0; r < level.rows; r++) {
    for (let c = startCol; c < endCol; c++) {
      const tile = level.grid[r][c];
      if (tile === TILE_EMPTY) continue;
      drawTile(tile, c * T - game.cameraX, r * T, r, c);
    }
  }

  // ── Turrets — always sit on ground ──
  for (const tr of level.turrets) {
    const tx = tr.col * T - game.cameraX;
    const groundAtTurret = findGroundY(tr.col * T + T/2);
    const ty = groundAtTurret - T * 2; // turret body sits 2 tiles above ground surface
    if (tx < -40 || tx > W + 40) continue;
    if (tr.hp <= 0) {
      // Destroyed — broken stem stump
      ctx.fillStyle = '#1a3a08';
      ctx.fillRect(tx + T - 3, ty + T, 6, T);
      ctx.fillStyle = '#2a4a12';
      ctx.fillRect(tx + T - 2, ty + T, 4, T);
      continue;
    }
    const tcx = tx+T, tcy = ty+T;
    const tPulse = 0.8 + 0.2 * Math.sin(t*3 + tr.col);

    // JUNGLE PLANT TURRET — carnivorous flower moltling, pixel art
    const s = 2.8;
    const bx = tcx - 5*s, by = tcy - 6*s;
    
    // Stem growing from ground
    ctx.fillStyle = '#2a6a18';
    ctx.fillRect(tcx - s, tcy, s*2, s*6);
    ctx.fillStyle = '#3a8a22';
    ctx.fillRect(tcx - s*0.5, tcy, s, s*6);
    
    // Leaf base
    ctx.fillStyle = '#2a7718';
    ctx.fillRect(tcx - s*3, tcy + s*2, s*2.5, s*1.5);
    ctx.fillRect(tcx + s*1.5, tcy + s*3, s*2.5, s*1.5);
    
    // Flower head — moltling body shape
    const shape = ["0011111100","0111111110","1111111111","1111111111","1111111111","0111111110","0011111100"];
    const hi3='#cc3366', mid3=tr.hp>tr.maxHp*0.5?'#aa2255':'#cc2222', shd3='#881144';
    shape.forEach((row,ry) => { for(let rx=0;rx<10;rx++) if(row[rx]==='1') { ctx.fillStyle = ry<=2?hi3: ry>=5?shd3: mid3; ctx.fillRect(bx+rx*s, by+ry*s, s+0.3, s+0.3); }});
    
    // Petals — spiky, around the head
    ctx.fillStyle = '#ff4488';
    ctx.fillRect(bx - s, by + s, s*1.5, s*3);
    ctx.fillRect(bx + s*10, by + s, s*1.5, s*3);
    ctx.fillRect(bx + s*2, by - s*1.5, s*2, s*1.5);
    ctx.fillRect(bx + s*6, by - s*1.5, s*2, s*1.5);
    
    // Eye — single, center, tracks player
    const ta = Math.atan2(player.y+PH/2 - (by+s*3), player.x+PW/2 - (bx+s*5));
    ctx.fillStyle = '#ffee00';
    ctx.fillRect(bx + s*3.5, by + s*2, s*3, s*3);
    ctx.fillStyle = '#000';
    const pupX = bx + s*4.5 + Math.cos(ta)*s*0.8;
    const pupY = by + s*3 + Math.sin(ta)*s*0.5;
    ctx.fillRect(pupX, pupY, s*1.2, s*1.5);
    
    // Barrel — thorny tongue that aims at player
    ctx.save(); ctx.translate(bx + s*5, by + s*3.5);
    ctx.rotate(ta);
    ctx.fillStyle = '#aa2255';
    ctx.fillRect(s*3, -s*0.6, s*5, s*1.2);
    ctx.fillStyle = '#cc3366';
    ctx.fillRect(s*3, -s*0.3, s*5, s*0.6);
    // Thorn tip
    ctx.fillStyle = '#ffee00';
    ctx.fillRect(s*7.5, -s, s*0.8, s*0.8);
    ctx.restore();

    // HP bar
    const barW = T*2-4;
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(tx+2, ty-4, barW, 3);
    ctx.fillStyle = tr.hp > tr.maxHp*0.5 ? '#44ff44' : '#ff4444';
    ctx.fillRect(tx+2, ty-4, barW*(tr.hp/tr.maxHp), 3);
  }

  // Tile overlay glow removed — baked into tile textures instead (perf)

  // ── Neon trails — no save/restore per dot ──
  for (const tr of trails) {
    const tsx = tr.x - game.cameraX;
    if (tsx < -10 || tsx > W + 10) continue; // skip offscreen
    ctx.globalAlpha = (tr.life / tr.maxLife) * 0.5;
    ctx.fillStyle = tr.color;
    const r = tr.size * (tr.life / tr.maxLife);
    ctx.fillRect(tsx - r, tr.y - r, r * 2, r * 2); // rect instead of arc — much cheaper
  }
  ctx.globalAlpha = 1;

  // ── Pickups — big, visible, easy to spot ──
  for (const p of pickups) {
    const sx = p.x - game.cameraX;
    if (sx < -30 || sx > W + 30) continue;
    if (p.life < 3 && Math.sin(performance.now()/80) > 0) continue; // blink
    const bob = Math.sin(performance.now()/200 + p.x) * 4;
    const pw = 26, ph = 26; // bigger box
    const pcx = sx + pw/2, pcy = p.y + bob + ph/2;
    // Outer glow ring (no shadowBlur — layered alpha)
    const glowCol = p.type==='spread'?'rgba(255,68,255,':'rgba(68,255,255,';
    const gc = p.type==='laser'?'rgba(255,68,68,': p.type==='life'?'rgba(68,255,68,':glowCol;
    ctx.fillStyle = gc + '0.2)';
    ctx.fillRect(sx-4, p.y+bob-4, pw+8, ph+8);
    ctx.fillStyle = gc + '0.1)';
    ctx.fillRect(sx-8, p.y+bob-8, pw+16, ph+16);
    // Box body
    ctx.fillStyle = p.type==='spread'?'#cc33cc': p.type==='rapid'?'#33cccc': p.type==='laser'?'#cc3333':'#33cc33';
    ctx.fillRect(sx, p.y+bob, pw, ph);
    // Shine top edge
    ctx.fillStyle = p.type==='spread'?'#ff88ff': p.type==='rapid'?'#88ffff': p.type==='laser'?'#ff8888':'#88ff88';
    ctx.fillRect(sx+1, p.y+bob+1, pw-2, 4);
    // Border
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sx, p.y+bob, pw, ph);
    // Label — big, bold
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(p.type==='spread'?'S': p.type==='rapid'?'R': p.type==='laser'?'L':'♥', pcx, p.y+bob+18);
    ctx.textAlign = 'left';
  }

  // ── Enemies ──
  for (const e of enemies) {
    if (!e.alive) continue;
    const sx = e.x - game.cameraX;
    if (sx+e.w < -20 || sx > W+20) continue;
    drawEnemy(e, sx, e.y);
  }

  // ── Boss ──
  drawBoss();

  // ── Bullets ──
  for (const b of bullets) {
    const sx = b.x - game.cameraX;
    if (b.enemy) {
      if (b.type === 'boss' || b.type === 'lob') {
        // Neon boss bullets
        ctx.save();
        ctx.shadowColor = boss?.phase===3 ? '#ff2244' : '#aa44ff';
        ctx.shadowBlur = 0;
        ctx.fillStyle = boss?.phase===3 ? '#ff4466' : '#cc66ff';
        ctx.beginPath(); ctx.arc(sx, b.y, 4, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(sx, b.y, 1.5, 0, Math.PI*2); ctx.fill();
        ctx.restore();
      } else if (b.type === 'shockwave') {
        // Ground shockwave
        ctx.save();
        ctx.shadowColor = '#ff8800';
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffaa44';
        ctx.fillRect(sx-4, b.y-3, 8, 6);
        ctx.fillStyle = '#fff';
        ctx.fillRect(sx-2, b.y-1, 4, 2);
        ctx.restore();
      } else {
        // Enemy bullets — bigger, pixel art style, visible
        const bs = b.type==='turret' ? 8 : 6;
        ctx.fillStyle = b.type==='turret'?'#ff2200':'#ff6600';
        ctx.fillRect(sx - bs/2, b.y - bs/2, bs, bs);
        // Inner bright core
        ctx.fillStyle = '#ffcc00';
        ctx.fillRect(sx - bs/4, b.y - bs/4, bs/2, bs/2);
        // Trail tail — 3 fading rects behind
        const a = Math.atan2(b.vy, b.vx);
        ctx.fillStyle = 'rgba(255,100,0,0.4)';
        ctx.fillRect(sx - Math.cos(a)*8 - 3, b.y - Math.sin(a)*8 - 3, 6, 6);
        ctx.fillStyle = 'rgba(255,100,0,0.2)';
        ctx.fillRect(sx - Math.cos(a)*14 - 2, b.y - Math.sin(a)*14 - 2, 4, 4);
      }
    } else if (b.type === 'laser') {
      ctx.save();
      ctx.strokeStyle = '#ff2244'; ctx.lineWidth = 3;
      ctx.shadowColor = '#ff0044'; ctx.shadowBlur = 0;
      const a = Math.atan2(b.vy, b.vx);
      ctx.beginPath(); ctx.moveTo(sx-Math.cos(a)*14, b.y-Math.sin(a)*14); ctx.lineTo(sx+Math.cos(a)*10, b.y+Math.sin(a)*10); ctx.stroke();
      // Inner bright core
      ctx.strokeStyle = '#ff8899'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx-Math.cos(a)*12, b.y-Math.sin(a)*12); ctx.lineTo(sx+Math.cos(a)*8, b.y+Math.sin(a)*8); ctx.stroke();
      ctx.shadowBlur = 0; ctx.restore();
    } else {
      ctx.save();
      const bulletColor = b.type==='spread'?'#ff88ff': b.type==='rapid'?'#88ffff':'#ffff44';
      const glowCol = b.type==='spread'?'#ff44ff': b.type==='rapid'?'#44ffff':'#ffff00';
      ctx.shadowColor = glowCol;
      ctx.shadowBlur = 0;
      ctx.fillStyle = bulletColor;
      const a = Math.atan2(b.vy, b.vx);
      ctx.translate(sx, b.y); ctx.rotate(a);
      ctx.fillRect(-3, -1.5, 6, 3);
      ctx.fillStyle = '#fff'; ctx.fillRect(-1, -0.5, 3, 1);
      ctx.restore();
    }
  }

  // ── Player ──
  if (game.state === 'playing' || game.state === 'dead') {
    const pal = getPalette();
    const alpha = game.invincibleTimer > 0 ? (Math.sin(performance.now()/50)>0?1:0.2) : 1;
    if (game.state !== 'dead') {
      drawMoltling(player.x - game.cameraX, player.y, pal, alpha);
      // HP bar above player
      const hpX = player.x - game.cameraX;
      const hpY = player.y - 10;
      const hpW = PW + 4;
      const hpH = 4;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(hpX - 2, hpY, hpW, hpH);
      for (let i = 0; i < CONFIG.playerMaxHp; i++) {
        const segX = hpX - 2 + i * (hpW / CONFIG.playerMaxHp) + 0.5;
        const segW = (hpW / CONFIG.playerMaxHp) - 1;
        ctx.fillStyle = i < player.hp ? '#44ff44' : '#441111';
        ctx.fillRect(segX, hpY + 0.5, segW, hpH - 1);
      }
    }
  }

  // ── Remote player (co-op) ──
  const mpR = getMP();
  if (mpR?.active && mpR.connected && mpR.remote.alive) {
    const r = mpR.remote;
    const remotePal = _buildPalette(r.color || 0x4488ff);
    const rsx = r.x - game.cameraX;
    // Draw "P2" label above remote player
    ctx.fillStyle = 'rgba(68,136,255,0.7)';
    ctx.font = 'bold 7px monospace';
    ctx.fillText('P2', rsx + 4, r.y - 8);
    // Draw remote moltling (reuse drawMoltling with overridden state)
    drawRemoteMoltling(rsx, r.y, remotePal, r);
  }

  // ── Particles ──
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life/p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - game.cameraX - p.size/2, p.y - p.size/2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  // ── Damage numbers ──
  ctx.font = 'bold 10px monospace';
  for (const d of damageNumbers) {
    ctx.globalAlpha = Math.max(0, d.life/d.maxLife);
    ctx.fillStyle = '#000'; ctx.fillText(d.text, d.x-game.cameraX-11, d.y+1);
    ctx.fillStyle = d.color; ctx.fillText(d.text, d.x-game.cameraX-12, d.y);
  }
  ctx.globalAlpha = 1;

  // ── Crosshair ──
  if (game.state === 'playing') {
    const cx = mouseX, cy = mouseY;
    const t = performance.now() / 1000;
    const pulse = 0.8 + 0.2 * Math.sin(t * 4); // subtle breathing
    const r1 = 10 * pulse, r2 = 16 * pulse;
    // Outer ring — neon glow
    ctx.shadowColor = '#ff2244'; ctx.shadowBlur = 0;
    ctx.strokeStyle = `rgba(255,34,68,${(0.6*pulse).toFixed(2)})`; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, r2, 0, Math.PI*2); ctx.stroke();
    ctx.shadowBlur = 0;
    // Inner ring
    ctx.strokeStyle = `rgba(255,255,255,${(0.8*pulse).toFixed(2)})`; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, r1, 0, Math.PI*2); ctx.stroke();
    // Cross lines — 4 pointed gaps
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx-r2-4, cy); ctx.lineTo(cx-r1-2, cy);
    ctx.moveTo(cx+r1+2, cy); ctx.lineTo(cx+r2+4, cy);
    ctx.moveTo(cx, cy-r2-4); ctx.lineTo(cx, cy-r1-2);
    ctx.moveTo(cx, cy+r1+2); ctx.lineTo(cx, cy+r2+4);
    ctx.stroke();
    // Center dot — bright red with glow
    ctx.shadowColor = '#ff4444'; ctx.shadowBlur = 0;
    ctx.fillStyle = '#ff4444'; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, Math.PI*2); ctx.fill();
    ctx.shadowBlur = 0;
  }

  // ── Wave reward HUD ──
  if (game.state === 'playing') {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(W-158, 4, 154, 22);
    ctx.font = '9px monospace'; ctx.fillStyle = '#ff8844';
    ctx.fillText(`🔥${CONFIG.waveAgiBurn(game.wave)} AGI → ${CONFIG.waveX1xMint(game.wave)} X1X`, W-153, 18);
  }

  // ── Boss warning flash ──
  if (boss && !boss.defeated && boss.phase === 2) {
    ctx.fillStyle = `rgba(255,0,34,${0.02 + 0.02 * Math.sin(performance.now()/200)})`;
    ctx.fillRect(0, 0, W, H);
  }

  ctx.restore();

  // ── Post-process: subtle scanlines + vignette (drawn outside shake transform) ──
  // Scanlines
  ctx.fillStyle = 'rgba(0,0,0,0.03)';
  for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
  // Vignette
  const vg = ctx.createRadialGradient(W/2, H/2, W*0.35, W/2, H/2, W*0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

// ════════════════════════════════════════════════
//  DRAW MOLTLING (exact MoltRunner sprite + gun arm)
// ════════════════════════════════════════════════
function drawMoltling(sx, sy, pal, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;

  const s = 3.4; // pixel scale (SNES-size moltling)
  const right = player.facingRight;

  // Soft neon glow under feet (elliptical, no visible rect)
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.shadowColor = pal.mid;
  ctx.shadowBlur = 0;
  ctx.fillStyle = pal.mid;
  ctx.beginPath();
  ctx.ellipse(sx + PW/2, sy + PH, PW*0.5, 3, 0, 0, Math.PI*2);
  ctx.fill();
  ctx.restore();
  // Subtle body aura
  ctx.save();
  ctx.globalAlpha = 0.06;
  ctx.shadowColor = pal.mid;
  ctx.shadowBlur = 0;
  ctx.fillStyle = pal.mid;
  ctx.beginPath(); ctx.arc(sx + PW/2, sy + PH*0.45, PW*0.65, 0, Math.PI*2); ctx.fill();
  ctx.restore();

  if (!right) { ctx.translate(sx + PW, 0); ctx.scale(-1, 1); sx = 0; }

  // ── Body blob (same oval shape as MoltRunner) ──
  const shape = [
    "0011111100",
    "0111111110",
    "1111111111",
    "1111111111",
    "1111111111",
    "1111111111",
    "0111111110",
    "0011111100",
  ];
  shape.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      if (row[rx] === "1") {
        ctx.fillStyle = ry <= 2 ? pal.hi : ry >= 6 ? pal.shd : pal.mid;
        ctx.fillRect(sx + rx * s + 1, sy + ry * s + 2, s + 0.5, s + 0.5);
      }
    }
  });

  // ── Arms (little nubs on sides) ──
  ctx.fillStyle = pal.arm;
  ctx.fillRect(sx - s * 0.5, sy + s * 3 + 2, s * 1.5, s * 1.5);  // back arm
  // Front arm is the gun arm (drawn separately below)

  // ── Antennae (poke through headband) ──
  ctx.fillStyle = pal.arm;
  ctx.fillRect(sx + s * 3 + 1, sy - s * 1.5 + 2, s * 0.8, s * 2);
  ctx.fillRect(sx + s * 6 + 1, sy - s * 1.5 + 2, s * 0.8, s * 2);
  ctx.fillStyle = pal.hi;
  ctx.beginPath(); ctx.arc(sx + s*3.4 + 1, sy - s*1.5 + 2, s*0.6, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(sx + s*6.4 + 1, sy - s*1.5 + 2, s*0.6, 0, Math.PI*2); ctx.fill();

  // ── RAMBO HEADBAND 🎀 ──
  const hbY = sy + s * 2 + 1; // sits across the forehead
  // Main band (red)
  ctx.fillStyle = '#dd2233';
  ctx.fillRect(sx + s * 1 + 1, hbY, s * 8, s * 0.8);
  // Highlight stripe
  ctx.fillStyle = '#ff4455';
  ctx.fillRect(sx + s * 1 + 1, hbY, s * 8, s * 0.3);
  // Knot on the back
  ctx.fillStyle = '#cc1122';
  ctx.fillRect(sx - s * 0.3, hbY - s * 0.2, s * 1.5, s * 1.2);
  // Tails flowing behind (animated!)
  const t = performance.now() / 1000;
  const wave1 = Math.sin(t * 4 + player.legFrame) * 2;
  const wave2 = Math.sin(t * 3.5 + player.legFrame + 1) * 3;
  ctx.fillStyle = '#dd2233';
  // Tail 1 (upper)
  ctx.fillRect(sx - s * 1.5 + wave1, hbY - s * 0.3, s * 1.5, s * 0.6);
  ctx.fillRect(sx - s * 3 + wave1 * 1.3, hbY - s * 0.1 + wave1 * 0.3, s * 1.8, s * 0.5);
  ctx.fillRect(sx - s * 4.5 + wave1 * 1.6, hbY + wave1 * 0.5, s * 1.8, s * 0.4);
  // Tail 2 (lower)
  ctx.fillStyle = '#bb1122';
  ctx.fillRect(sx - s * 1.2 + wave2, hbY + s * 0.4, s * 1.3, s * 0.5);
  ctx.fillRect(sx - s * 2.8 + wave2 * 1.2, hbY + s * 0.6 + wave2 * 0.3, s * 1.6, s * 0.4);
  ctx.fillRect(sx - s * 4.2 + wave2 * 1.5, hbY + s * 0.5 + wave2 * 0.5, s * 1.5, s * 0.35);

  // ── Eyes (big, cute, dark with white highlights) ──
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(sx + s*3 + 1, sy + s*3 + 2, s*2, s*2);
  ctx.fillRect(sx + s*6 + 1, sy + s*3 + 2, s*2, s*2);
  // Eye highlights
  ctx.fillStyle = '#fff';
  ctx.fillRect(sx + s*3.8 + 1, sy + s*3 + 2, s*0.7, s*0.7);
  ctx.fillRect(sx + s*6.8 + 1, sy + s*3 + 2, s*0.7, s*0.7);

  // ── Blush marks (the cute touch!) ──
  ctx.fillStyle = pal.blush;
  ctx.fillRect(sx + s*2 + 1, sy + s*5 + 2, s*1, s*0.6);
  ctx.fillRect(sx + s*7 + 1, sy + s*5 + 2, s*1, s*0.6);

  // ── Legs (animated) ──
  const legOff = player.onGround ? Math.sin(player.legFrame * 8) * 2 : 1.5;
  ctx.fillStyle = pal.leg;
  ctx.fillRect(sx + s*3 + 1, sy + s*8 + 2 + legOff, s*1.8, s*1.5);
  ctx.fillRect(sx + s*6 + 1, sy + s*8 + 2 - legOff, s*1.8, s*1.5);

  // ── Gun arm (rotates toward mouse) ──
  ctx.save();
  const armX = sx + s * 9 + 1;
  const armY = sy + s * 3.5 + 2;
  ctx.translate(armX, armY);
  // Adjust angle for facing
  let gunAngle = player.aimAngle;
  if (!right) gunAngle = Math.PI - gunAngle;
  ctx.rotate(gunAngle);
  // Arm
  ctx.fillStyle = pal.arm;
  ctx.fillRect(0, -s*0.6, s*2.5, s*1.2);
  // Gun body
  ctx.fillStyle = '#555';
  ctx.fillRect(s*2, -s*0.8, s*3.5, s*1.6);
  ctx.fillStyle = '#777';
  ctx.fillRect(s*2, -s*0.8, s*3.5, s*0.5);
  // Barrel
  ctx.fillStyle = '#888';
  ctx.fillRect(s*5, -s*0.4, s*2.5, s*0.8);
  ctx.fillStyle = '#999';
  ctx.fillRect(s*7, -s*0.3, s*1, s*0.6);
  // Muzzle flash with neon glow
  if (player.muzzleFlash > 0) {
    ctx.shadowColor = '#ffff44';
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffff44';
    ctx.beginPath(); ctx.arc(s*8, 0, s*2, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(s*8, 0, s*1, 0, Math.PI*2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();

  ctx.restore();
}

// ════════════════════════════════════════════════
//  DRAW REMOTE MOLTLING (co-op partner)
// ════════════════════════════════════════════════
function drawRemoteMoltling(sx, sy, pal, remote) {
  ctx.save();
  const s = 3.4; // match player scale
  const right = remote.facingRight;

  // Soft neon glow
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.shadowColor = pal.mid; ctx.shadowBlur = 0;
  ctx.fillStyle = pal.mid;
  ctx.beginPath(); ctx.ellipse(sx + PW/2, sy + PH, PW*0.5, 3, 0, 0, Math.PI*2); ctx.fill();
  ctx.restore();

  if (!right) { ctx.translate(sx + PW, 0); ctx.scale(-1, 1); sx = 0; }

  // Body
  const shape = ["0011111100","0111111110","1111111111","1111111111","1111111111","1111111111","0111111110","0011111100"];
  shape.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      if (row[rx] === "1") {
        ctx.fillStyle = ry <= 2 ? pal.hi : ry >= 6 ? pal.shd : pal.mid;
        ctx.fillRect(sx + rx*s + 1, sy + ry*s + 2, s+0.5, s+0.5);
      }
    }
  });

  // Arms
  ctx.fillStyle = pal.arm;
  ctx.fillRect(sx - s*0.5, sy + s*3 + 2, s*1.5, s*1.5);

  // Antennae
  ctx.fillStyle = pal.arm;
  ctx.fillRect(sx + s*3 + 1, sy - s*1.5 + 2, s*0.8, s*2);
  ctx.fillRect(sx + s*6 + 1, sy - s*1.5 + 2, s*0.8, s*2);
  ctx.fillStyle = pal.hi;
  ctx.beginPath(); ctx.arc(sx+s*3.4+1, sy-s*1.5+2, s*0.6, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(sx+s*6.4+1, sy-s*1.5+2, s*0.6, 0, Math.PI*2); ctx.fill();

  // Headband (blue for P2)
  const hbY = sy + s*2 + 1;
  ctx.fillStyle = '#2244dd';
  ctx.fillRect(sx+s*1+1, hbY, s*8, s*0.8);
  ctx.fillStyle = '#4466ff';
  ctx.fillRect(sx+s*1+1, hbY, s*8, s*0.3);
  ctx.fillStyle = '#1133cc';
  ctx.fillRect(sx-s*0.3, hbY-s*0.2, s*1.5, s*1.2);
  const t = performance.now()/1000;
  const w1 = Math.sin(t*4+remote.legFrame)*2, w2 = Math.sin(t*3.5+remote.legFrame+1)*3;
  ctx.fillStyle = '#2244dd';
  ctx.fillRect(sx-s*1.5+w1, hbY-s*0.3, s*1.5, s*0.6);
  ctx.fillRect(sx-s*3+w1*1.3, hbY-s*0.1+w1*0.3, s*1.8, s*0.5);
  ctx.fillRect(sx-s*4.5+w1*1.6, hbY+w1*0.5, s*1.8, s*0.4);
  ctx.fillStyle = '#1133bb';
  ctx.fillRect(sx-s*1.2+w2, hbY+s*0.4, s*1.3, s*0.5);
  ctx.fillRect(sx-s*2.8+w2*1.2, hbY+s*0.6+w2*0.3, s*1.6, s*0.4);

  // Eyes
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(sx+s*3+1, sy+s*3+2, s*2, s*2);
  ctx.fillRect(sx+s*6+1, sy+s*3+2, s*2, s*2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(sx+s*3.8+1, sy+s*3+2, s*0.7, s*0.7);
  ctx.fillRect(sx+s*6.8+1, sy+s*3+2, s*0.7, s*0.7);

  // Blush
  ctx.fillStyle = pal.blush;
  ctx.fillRect(sx+s*2+1, sy+s*5+2, s, s*0.6);
  ctx.fillRect(sx+s*7+1, sy+s*5+2, s, s*0.6);

  // Legs
  const legOff = Math.sin(remote.legFrame * 8) * 2;
  ctx.fillStyle = pal.leg;
  ctx.fillRect(sx+s*3+1, sy+s*8+2+legOff, s*1.8, s*1.5);
  ctx.fillRect(sx+s*6+1, sy+s*8+2-legOff, s*1.8, s*1.5);

  // Gun arm
  ctx.save();
  ctx.translate(sx + s*9 + 1, sy + s*3.5 + 2);
  let gunAngle = remote.aimAngle;
  if (!right) gunAngle = Math.PI - gunAngle;
  ctx.rotate(gunAngle);
  ctx.fillStyle = pal.arm;
  ctx.fillRect(0, -s*0.6, s*2.5, s*1.2);
  ctx.fillStyle = '#555';
  ctx.fillRect(s*2, -s*0.8, s*3.5, s*1.6);
  ctx.fillStyle = '#888';
  ctx.fillRect(s*5, -s*0.4, s*2.5, s*0.8);
  if (remote.muzzleFlash > 0) {
    ctx.shadowColor = '#ffff44'; ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffff44';
    ctx.beginPath(); ctx.arc(s*8, 0, s*1.5, 0, Math.PI*2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();

  ctx.restore();
}

// ════════════════════════════════════════════════
//  DRAW ENEMY (16-bit style)
// ════════════════════════════════════════════════
function drawEnemy(e, sx, sy) {
  const f = e.flash > 0;
  const t = performance.now() / 1000;
  // Stable facing — only update when moving, prevents flip-flashing
  if (e.vx > 5) e._facing = 1;
  else if (e.vx < -5) e._facing = -1;
  if (!e._facing) e._facing = -1; // default face left (toward player)
  const facingRight = e._facing > 0;

  switch (e.type) {

    case 'runner': {
      // JUNGLE MONKEY MOLTLING — green, long arms, wild eyes, little tail
      const s = 3.4;
      const bob = Math.floor(Math.sin(e.anim * 8) * 1.5);
      const legOff = Math.floor(Math.sin(e.anim * 14) * 2.5);
      const bx = sx + (e.w - 10*s)/2;
      const by = sy + e.h - 8*s - s*2 + bob;

      ctx.save();
      

      // Body — green moltling shape
      const shape = ["0011111100","0111111110","1111111111","1111111111","1111111111","1111111111","0111111110","0011111100"];
      const hi='#55cc33', mid=f?'#fff':'#3a9922', shd=f?'#fff':'#2a7718';
      shape.forEach((row,ry) => { for(let rx=0;rx<10;rx++) if(row[rx]==='1') { ctx.fillStyle=f?'#fff': ry<=2?hi: ry>=6?shd: mid; ctx.fillRect(bx+rx*s, by+ry*s, s+0.5, s+0.5); }});

      // Long monkey arms — reach down further
      ctx.fillStyle = f?'#fff':'#2a7718';
      ctx.fillRect(bx - s*1.5, by + s*2, s*1.5, s*4);  // left arm (long!)
      ctx.fillRect(bx + s*10, by + s*2, s*1.5, s*4); // right arm (long!)
      // Hands
      ctx.fillStyle = f?'#fff':'#1a5510';
      ctx.fillRect(bx - s*2, by + s*5.5, s*2, s*1.5);
      ctx.fillRect(bx + s*10, by + s*5.5, s*2, s*1.5);

      // Tail — curly, behind body
      ctx.fillStyle = f?'#fff':'#2a7718';
      ctx.fillRect(bx - s*1, by + s*6, s*1, s*2);
      ctx.fillRect(bx - s*2, by + s*7, s*1.5, s*1);
      ctx.fillRect(bx - s*2.5, by + s*6.5, s*1, s*1);

      // Wild eyes — big, yellow with tiny pupils
      ctx.fillStyle = '#ffee00';
      ctx.fillRect(bx + s*2.5, by + s*2.5, s*2.5, s*2.5);
      ctx.fillRect(bx + s*5.5, by + s*2.5, s*2.5, s*2.5);
      // Tiny angry pupils
      ctx.fillStyle = '#000';
      ctx.fillRect(bx + s*3.5, by + s*3.2, s*1, s*1.5);
      ctx.fillRect(bx + s*6.5, by + s*3.2, s*1, s*1.5);
      // Angry brow line
      ctx.fillStyle = f?'#fff':'#1a5510';
      ctx.fillRect(bx + s*2, by + s*2, s*3, s*0.7);
      ctx.fillRect(bx + s*5.5, by + s*2, s*3, s*0.7);

      // Ears — pointy, monkey style
      ctx.fillStyle = f?'#fff':'#55cc33';
      ctx.fillRect(bx + s*0.5, by - s*0.5, s*1.5, s*1.5);
      ctx.fillRect(bx + s*8.5, by - s*0.5, s*1.5, s*1.5);
      ctx.fillStyle = '#ffaa88';
      ctx.fillRect(bx + s*0.8, by, s*0.8, s*0.8);
      ctx.fillRect(bx + s*8.8, by, s*0.8, s*0.8);

      // Open mouth — screaming
      ctx.fillStyle = '#1a0a00';
      ctx.fillRect(bx + s*3.5, by + s*5.5, s*3, s*1.5);
      ctx.fillStyle = '#cc3333';
      ctx.fillRect(bx + s*4, by + s*6, s*2, s*0.8);

      // Legs
      ctx.fillStyle = f?'#fff':'#2a7718';
      ctx.fillRect(bx + s*3, by + s*8 + legOff, s*2, s*1.5);
      ctx.fillRect(bx + s*6, by + s*8 - legOff, s*2, s*1.5);
      ctx.fillStyle = f?'#fff':'#1a5510';
      ctx.fillRect(bx + s*2.5, by + s*9.2 + legOff, s*2.5, s*0.8);
      ctx.fillRect(bx + s*5.5, by + s*9.2 - legOff, s*2.5, s*0.8);

      ctx.restore();
      break;
    }

    case 'soldier': {
      // JUNGLE WARRIOR MOLTLING — like the player but darker green, scar, bone armor, armed
      const s = 3.6;
      const bob = Math.floor(Math.sin(e.anim * 4) * 1);
      const legOff = Math.floor(Math.sin(e.anim * 8) * 2);
      const bx = sx + (e.w - 10*s)/2;
      const by = sy + e.h - 8*s - s*2 + bob;

      ctx.save();
      

      // Body — dark olive green moltling (same shape as player)
      const shape = ["0011111100","0111111110","1111111111","1111111111","1111111111","1111111111","0111111110","0011111100"];
      const hi='#668844', mid=f?'#fff':'#4a6630', shd=f?'#fff':'#334420';
      shape.forEach((row,ry) => { for(let rx=0;rx<10;rx++) if(row[rx]==='1') { ctx.fillStyle=f?'#fff': ry<=2?hi: ry>=6?shd: mid; ctx.fillRect(bx+rx*s, by+ry*s, s+0.5, s+0.5); }});

      // Bone armor vest — white/cream stripes over body
      if (!f) {
        ctx.fillStyle = '#ccbb99';
        ctx.fillRect(bx + s*2, by + s*2.5, s*6, s*0.8);
        ctx.fillRect(bx + s*2, by + s*4, s*6, s*0.8);
        ctx.fillRect(bx + s*1.5, by + s*2.5, s*0.8, s*2.5);
        ctx.fillRect(bx + s*8, by + s*2.5, s*0.8, s*2.5);
      }

      // Scar across eye — diagonal dark line
      if (!f) {
        ctx.fillStyle = '#1a2a08';
        ctx.fillRect(bx + s*5, by + s*1.5, s*0.6, s*4);
      }

      // Angry eyes — orange-red
      ctx.fillStyle = '#ff6600';
      ctx.fillRect(bx + s*2.5, by + s*3, s*2, s*2);
      ctx.fillRect(bx + s*6, by + s*3, s*2, s*2);
      ctx.fillStyle = '#000';
      ctx.fillRect(bx + s*3.2, by + s*3.3, s*1, s*1.2);
      ctx.fillRect(bx + s*6.5, by + s*3.3, s*1, s*1.2);

      // Headband — red (enemy team)
      ctx.fillStyle = '#cc2200';
      ctx.fillRect(bx + s*1, by + s*1.8, s*8, s*0.8);
      // Tails
      ctx.fillRect(bx - s*0.5, by + s*1.5, s*1.5, s*0.5);
      ctx.fillRect(bx - s*1.5, by + s*1.8, s*1.5, s*0.4);

      // Antennae — short, battle-damaged
      ctx.fillStyle = f?'#fff':'#334420';
      ctx.fillRect(bx + s*3, by - s*1, s*0.8, s*1.8);
      ctx.fillRect(bx + s*6.5, by - s*1.5, s*0.8, s*2);
      ctx.fillStyle = f?'#fff':'#668844';
      ctx.fillRect(bx + s*3.2, by - s*1.2, s*0.5, s*0.5);
      ctx.fillRect(bx + s*6.7, by - s*1.7, s*0.5, s*0.5);

      // Arms + gun
      ctx.fillStyle = f?'#fff':'#334420';
      ctx.fillRect(bx - s*0.5, by + s*3.5, s*1.5, s*1.5);
      ctx.fillRect(bx + s*9.5, by + s*3, s*1.5, s*1.5);
      // Thorn gun
      ctx.fillStyle = '#444';
      ctx.fillRect(bx + s*10.5, by + s*3.3, s*3.5, s*1);
      ctx.fillStyle = '#666';
      ctx.fillRect(bx + s*10.5, by + s*3.3, s*3.5, s*0.3);

      // Legs
      ctx.fillStyle = f?'#fff':'#334420';
      ctx.fillRect(bx + s*3, by + s*8 + legOff, s*2, s*1.5);
      ctx.fillRect(bx + s*6, by + s*8 - legOff, s*2, s*1.5);
      ctx.fillStyle = f?'#fff':'#223312';
      ctx.fillRect(bx + s*2.5, by + s*9.2 + legOff, s*2.5, s*0.8);
      ctx.fillRect(bx + s*5.5, by + s*9.2 - legOff, s*2.5, s*0.8);

      ctx.restore();
      break;
    }

    case 'flyer': {
      // JUNGLE BAT MOLTLING — dark body, big jagged wings, red eyes, menacing
      const s = 3.4;
      const wingBeat = Math.sin(e.anim * 10);
      const drift = Math.sin(e.anim * 2.5) * 2;
      const bx = sx + (e.w - 10*s)/2;
      const by = sy + drift;

      ctx.save();
      

      // WINGS — big, dark, jagged bat wings (pixel rects)
      const wo = wingBeat * 12; // wing flap offset
      // Left wing — 3 segments getting wider
      ctx.fillStyle = f?'#fff':'#2a1a3a';
      ctx.fillRect(bx - s*3 + wo, by + s*1, s*3, s*2);
      ctx.fillRect(bx - s*5 + wo*1.3, by + s*0.5, s*3, s*2.5);
      ctx.fillRect(bx - s*6.5 + wo*1.5, by + s*1.5, s*2, s*2);
      // Wing points (jagged edge)
      ctx.fillStyle = f?'#fff':'#1a0a2a';
      ctx.fillRect(bx - s*6.5 + wo*1.5, by + s*0.5, s*1, s*1.5);
      ctx.fillRect(bx - s*5 + wo*1.3, by, s*1, s*1);
      // Right wing
      ctx.fillStyle = f?'#fff':'#2a1a3a';
      ctx.fillRect(bx + s*10 - wo, by + s*1, s*3, s*2);
      ctx.fillRect(bx + s*12 - wo*1.3, by + s*0.5, s*3, s*2.5);
      ctx.fillRect(bx + s*14.5 - wo*1.5, by + s*1.5, s*2, s*2);
      ctx.fillStyle = f?'#fff':'#1a0a2a';
      ctx.fillRect(bx + s*15.5 - wo*1.5, by + s*0.5, s*1, s*1.5);
      ctx.fillRect(bx + s*14 - wo*1.3, by, s*1, s*1);

      // Body — dark purple moltling shape
      const shape = ["0011111100","0111111110","1111111111","1111111111","1111111111","1111111111","0111111110","0011111100"];
      const hi2='#4a2a5a', mid2=f?'#fff':'#3a1a4a', shd2=f?'#fff':'#2a0a3a';
      shape.forEach((row,ry) => { for(let rx=0;rx<10;rx++) if(row[rx]==='1') { ctx.fillStyle=f?'#fff': ry<=2?hi2: ry>=6?shd2: mid2; ctx.fillRect(bx+rx*s, by+ry*s, s+0.3, s+0.3); }});

      // Ears — pointy bat ears
      ctx.fillStyle = f?'#fff':'#3a1a4a';
      ctx.fillRect(bx + s*1.5, by - s*2, s*1.5, s*2.5);
      ctx.fillRect(bx + s*7.5, by - s*2, s*1.5, s*2.5);
      ctx.fillStyle = f?'#fff':'#5a2a6a';
      ctx.fillRect(bx + s*1.8, by - s*1.5, s*0.8, s*1.5);
      ctx.fillRect(bx + s*7.8, by - s*1.5, s*0.8, s*1.5);

      // Eyes — glowing red, angry
      ctx.fillStyle = '#ff2200';
      ctx.fillRect(bx + s*3, by + s*2.5, s*2, s*2);
      ctx.fillRect(bx + s*5.5, by + s*2.5, s*2, s*2);
      ctx.fillStyle = '#ffaa00';
      ctx.fillRect(bx + s*3.5, by + s*2.8, s*0.8, s*0.8);
      ctx.fillRect(bx + s*6, by + s*2.8, s*0.8, s*0.8);

      // Fangs
      ctx.fillStyle = '#eeeecc';
      ctx.fillRect(bx + s*3.5, by + s*5.5, s*0.7, s*1.5);
      ctx.fillRect(bx + s*6.5, by + s*5.5, s*0.7, s*1.5);

      // Small dangling feet
      ctx.fillStyle = f?'#fff':'#2a0a3a';
      ctx.fillRect(bx + s*3.5, by + s*8, s*1.2, s*1);
      ctx.fillRect(bx + s*6, by + s*8, s*1.2, s*1);

      ctx.restore();
      break;
    }

    case 'heavy': {
      // JUNGLE GORILLA MOLTLING — huge, dark, angry brow, massive arms
      const s = 4.5;
      const bob = Math.floor(Math.sin(e.anim * 2.5) * 2);
      const legOff = Math.floor(Math.sin(e.anim * 5) * 3);
      const bx = sx + (e.w - 10*s)/2;
      const by = sy + e.h - 8*s - s*3 + bob;

      ctx.save();
      

      // Body — dark grey-brown
      const shape = ["0011111100","0111111110","1111111111","1111111111","1111111111","1111111111","0111111110","0011111100"];
      const hi='#5a5a5a', mid3=f?'#fff':'#3a3a3a', shd3=f?'#fff':'#2a2a2a';
      shape.forEach((row,ry) => { for(let rx=0;rx<10;rx++) if(row[rx]==='1') { ctx.fillStyle=f?'#fff': ry<=2?hi: ry>=6?shd3: mid3; ctx.fillRect(bx+rx*s, by+ry*s, s+0.5, s+0.5); }});

      // Chest plate — lighter belly
      ctx.fillStyle = f?'#fff':'#6a6a5a';
      ctx.fillRect(bx + s*3, by + s*4, s*4, s*3);

      // MASSIVE arms — gorilla-long, reach past legs
      ctx.fillStyle = f?'#fff':'#2a2a2a';
      ctx.fillRect(bx - s*3, by + s*1, s*3, s*6);  // left arm
      ctx.fillRect(bx + s*10, by + s*1, s*3, s*6); // right arm
      // Fists — big, dark
      ctx.fillStyle = f?'#fff':'#1a1a1a';
      ctx.fillRect(bx - s*4, by + s*6, s*4, s*3);
      ctx.fillRect(bx + s*10, by + s*6, s*4, s*3);
      // Knuckle ridges
      ctx.fillStyle = '#4a4a4a';
      ctx.fillRect(bx - s*4, by + s*6, s*4, s*0.8);
      ctx.fillRect(bx + s*10, by + s*6, s*4, s*0.8);

      // Heavy brow ridge
      ctx.fillStyle = f?'#fff':'#1a1a1a';
      ctx.fillRect(bx + s*1.5, by + s*1.5, s*7, s*1.2);
      // Small angry eyes under brow
      ctx.fillStyle = '#ff2200';
      ctx.fillRect(bx + s*3, by + s*3, s*2, s*1.5);
      ctx.fillRect(bx + s*5.5, by + s*3, s*2, s*1.5);
      ctx.fillStyle = '#000';
      ctx.fillRect(bx + s*3.5, by + s*3.2, s*1, s*1);
      ctx.fillRect(bx + s*6, by + s*3.2, s*1, s*1);

      // Nostrils — flat gorilla nose
      ctx.fillStyle = '#1a1a1a';
      ctx.fillRect(bx + s*4, by + s*5, s*0.8, s*0.8);
      ctx.fillRect(bx + s*5.5, by + s*5, s*0.8, s*0.8);

      // Mouth — grimace
      ctx.fillStyle = '#0a0a0a';
      ctx.fillRect(bx + s*3, by + s*6, s*4, s*1);
      ctx.fillStyle = '#888';
      ctx.fillRect(bx + s*3.2, by + s*6, s*0.6, s*0.8);
      ctx.fillRect(bx + s*5.2, by + s*6, s*0.6, s*0.8);
      ctx.fillRect(bx + s*6.2, by + s*6, s*0.6, s*0.8);

      // Short thick legs
      ctx.fillStyle = f?'#fff':'#2a2a2a';
      ctx.fillRect(bx + s*2.5, by + s*8 + legOff, s*3, s*2.5);
      ctx.fillRect(bx + s*5.5, by + s*8 - legOff, s*3, s*2.5);
      ctx.fillStyle = f?'#fff':'#1a1a1a';
      ctx.fillRect(bx + s*2, by + s*10 + legOff, s*4, s*1);
      ctx.fillRect(bx + s*5, by + s*10 - legOff, s*4, s*1);

      ctx.restore();
      break;
    }
  }

  // HP bar — positioned relative to hitbox, above enemy
  if (e.maxHp > 1 && e.hp > 0) {
    const bw = e.w + 8;
    const hpX = sx + (e.w - bw) / 2;
    const hpY = sy - 8;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(hpX, hpY, bw, 5);
    ctx.fillStyle = e.hp > e.maxHp*0.5 ? '#44ff44' : e.hp > e.maxHp*0.25 ? '#ffaa00' : '#ff4444';
    ctx.fillRect(hpX, hpY, bw*(e.hp/e.maxHp), 5);
  }
}

// ── Game loop ──
let lastTime = 0;
function loop(ts) {
  const dt = Math.min((ts - lastTime) / 1000, 0.05);
  lastTime = ts;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

// ── Init ──
showOverlay('MOLTGUNNER',
  'WASD / Arrows — Move · Space — Jump\nClick — Shoot · Mouse — Aim\n\nKill all enemies → Fight the boss → Clear the wave!\n🔥 Burn AGI → Mint X1X → Survive', 'start');
if (ui.startBtn) ui.startBtn.addEventListener('click', startGame);
if (ui.claimBtn) ui.claimBtn.addEventListener('click', claimAndNext);
// Wallet button
const walletBtn = document.getElementById('btn-wallet');
if (walletBtn) walletBtn.addEventListener('click', connectWallet);
setTimeout(() => { if (getProvider()) { const wb = document.getElementById('btn-wallet'); if (wb) wb.textContent = '🔗 Connect Wallet'; } }, 500);

// ── Multiplayer UI ──
const mpOverlay = document.getElementById('mp-overlay');
const mpStatus = document.getElementById('mp-status');
const mpCodeInput = document.getElementById('mp-code');

document.getElementById('btn-coop')?.addEventListener('click', () => {
  hideOverlay();
  if (mpOverlay) mpOverlay.classList.remove('hidden');
});

document.getElementById('mp-back')?.addEventListener('click', () => {
  if (mpOverlay) mpOverlay.classList.add('hidden');
  showOverlay('MOLTGUNNER', 'WASD / Arrows — Move · Space — Jump\nClick — Shoot · Mouse — Aim\n\nKill all enemies → Fight the boss → Clear the wave!\n🔥 Burn AGI → Mint X1X → Survive', 'start');
});

document.getElementById('mp-host')?.addEventListener('click', async () => {
  if (mpStatus) mpStatus.textContent = 'Creating room...';
  const mpState = createMultiplayer();
  const color = _clawPaletteHex || 0xef233c;
  const code = await hostRoom(color);
  if (mpStatus) mpStatus.innerHTML = `Room code: <b style="color:#4466ff;font-size:16px;letter-spacing:4px">${code}</b><br>Waiting for player 2...`;

  mpState.onRemoteJoin = (data) => {
    if (mpStatus) mpStatus.textContent = 'Player 2 connected! Starting...';
    setTimeout(() => {
      if (mpOverlay) mpOverlay.classList.add('hidden');
      startCoopGame();
    }, 800);
  };
  mpState.onRemoteLeave = () => { showToast('Player 2 disconnected'); };
  mpState.onRemoteBullets = (bulletsArr) => {
    for (const b of bulletsArr) {
      bullets.push({ ...b, enemy: false, remote: true });
    }
  };
});

document.getElementById('mp-join')?.addEventListener('click', async () => {
  const code = mpCodeInput?.value?.trim();
  if (!code || code.length < 4) { if (mpStatus) mpStatus.textContent = 'Enter a 4-letter code'; return; }
  if (mpStatus) mpStatus.textContent = 'Joining...';
  const mpState = createMultiplayer();
  const color = _clawPaletteHex || 0x4488ff;
  await joinRoom(code, color);

  mpState.onRemoteJoin = (data) => {
    if (mpStatus) mpStatus.textContent = 'Connected to host! Starting...';
    setTimeout(() => {
      if (mpOverlay) mpOverlay.classList.add('hidden');
      startCoopGame();
    }, 800);
  };
  mpState.onRemoteLeave = () => { showToast('Host disconnected'); };
  mpState.onRemoteBullets = (bulletsArr) => {
    for (const b of bulletsArr) {
      bullets.push({ ...b, enemy: false, remote: true });
    }
  };
  mpState.onHostEnemySync = (data) => {
    if (data.boss) {
      // Sync boss state from host
      if (boss && !boss.defeated) Object.assign(boss, data.boss);
      else if (data.boss.hp > 0 && !boss) { boss = { ...data.boss, flashTimer:0, eyeGlow:0, shieldAngle:0, attackTimer:2, attackPattern:0 }; }
    } else {
      // Sync enemy positions from host
      syncEnemiesFromHost(data);
    }
  };

  // Wait a moment then send join again (in case first was missed)
  setTimeout(() => {
    const m = getMP();
    if (m && !m.connected) {
      joinRoom(code, color); // retry
    }
  }, 2000);
});

// Sync enemies from host data
function syncEnemiesFromHost(hostEnemies) {
  // Simple approach: replace enemy positions with host state
  // Match by index (host is authoritative)
  while (enemies.length < hostEnemies.length) {
    enemies.push({ ...hostEnemies[enemies.length], flash: 0, shootTimer: 1+Math.random()*2 });
  }
  while (enemies.length > hostEnemies.length) enemies.pop();
  for (let i = 0; i < hostEnemies.length; i++) {
    const he = hostEnemies[i];
    enemies[i].x = he.x; enemies[i].y = he.y;
    enemies[i].vx = he.vx; enemies[i].hp = he.hp;
    enemies[i].alive = he.alive; enemies[i].type = he.type;
    enemies[i].w = he.w; enemies[i].h = he.h;
    enemies[i].maxHp = he.maxHp;
  }
}

function startCoopGame() {
  startGame();
  setStatus(`CO-OP — Room: ${getMP()?.roomCode || '???'}`);
}

updateHUD();
loadSFX().then(() => console.log('[MoltGunner] Audio ready'));
requestAnimationFrame(loop);
