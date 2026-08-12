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
let _bgLoadCount = 0, _bgTotal = 0;
['jungle','jungle2','jungle3','jungle4','jungle5','caverns','fortress','ruins','hivemind'].forEach(name => {
  _bgTotal++;
  const ext = name.startsWith('jungle') ? 'jpg' : 'png';
  const img = new Image();
  img.onload = () => { _bgLoadCount++; };
  img.src = `bg-${name}.${ext}`;
  bgImages[name] = img;
});
const levelBgMap = { 1:'jungle', 2:'jungle2', 3:'jungle3', 4:'jungle4', 5:'jungle5' };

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
  // Priority: X1 Wallet → Backpack → Phantom/other
  // X1 Wallet is the preferred wallet for X1 blockchain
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
    [sessionPda, sessionBump] = PublicKey.findProgramAddressSync([new TextEncoder().encode("gunner_session"), statePda.toBuffer(), wk.toBuffer()], pid);
    x1xAta = await getAssociatedTokenAddress(xm, wk, false, TOKEN_PROGRAM_ID);
    try { await getAccount(connection, x1xAta, "confirmed", TOKEN_PROGRAM_ID); x1xAtaExists = true; } catch { x1xAtaExists = false; }
  } catch (e) { console.error("loadProgramState:", e); }
}

function buildClaimWaveIxData(wave) {
  const d = new Uint8Array(16);
  d.set([215,35,176,137,172,176,45,228], 0); // claim_wave_gunner discriminator
  let n = BigInt(wave);
  for (let i = 0; i < 8; i++) { d[8+i] = Number(n & 0xffn); n >>= 8n; }
  return d;
}

async function claimOnChain(waveNum) {
  if (!wallet?.publicKey) { showToast("Connect wallet first"); return false; }
  if (CONFIG.mode === "mock") { showToast(`Mock: Wave ${waveNum} → ${CONFIG.waveX1xMint(waveNum)} X1X!`); return true; }
  if (!CONFIG.gameProgramId || !CONFIG.x1xMint) { showToast("Program not configured"); return false; }

  try {
    // Single claim_wave_gunner(waveNum) — 10× MoltRunner rates
    // Program burns wave*100 AGI, mints wave*1000 X1X
    const agiEst = waveNum * 100;
    const x1xEst = waveNum * 1000;
    
    setStatus(`🔥 Burning ${agiEst} AGI → Minting ${x1xEst} X1X... approve in wallet`);
    
    const wk = wallet.publicKey instanceof PublicKey ? wallet.publicKey : new PublicKey(wallet.publicKey.toString());
    if (!agiAta || !statePda || !sessionPda || !x1xAta) {
      showToast("Missing accounts — reconnect wallet"); return false;
    }

    // Check XNT balance for gas
    try {
      const bal = await connection.getBalance(wk);
      if (bal < 1_000_000) {
        showToast(`⚠️ Not enough XNT for fees! Get XNT at xdex.x1.xyz`);
        return false;
      }
    } catch {}

    // Check AGI balance
    try {
      const agiAccount = await getAccount(connection, agiAta, "confirmed", agiTokenProgram);
      const agiBalance = Number(agiAccount.amount) / Math.pow(10, agiDecimals);
      if (agiBalance < agiEst) {
        showToast(`⚠️ Not enough AGI! Need ${agiEst} but have ${agiBalance.toFixed(1)}. Get AGI at xdex.x1.xyz`);
        return false;
      }
    } catch {
      showToast("⚠️ No AGI tokens in wallet! Get AGI at xdex.x1.xyz");
      return false;
    }

    const pid = new PublicKey(CONFIG.gameProgramId);
    const am = new PublicKey(CONFIG.agiMint);
    const xm = new PublicKey(CONFIG.x1xMint);
    const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
    const ixData = buildClaimWaveIxData(waveNum);

    console.log("=== MOLTGUNNER CLAIM DEBUG ===");
    console.log("Wave:", waveNum, "| Burn:", agiEst, "AGI | Mint:", x1xEst, "X1X");
    console.log("ixData (hex):", Array.from(ixData).map(b => b.toString(16).padStart(2, '0')).join(''));
    console.log("Accounts:", {
      state: statePda.toString(), session: sessionPda.toString(),
      player: wk.toString(), agiMint: am.toString(), agiAta: agiAta.toString(),
      x1xMint: xm.toString(), x1xAta: x1xAta.toString(),
      tokenProgram: (agiTokenProgram || TOKEN_PROGRAM_ID).toString(),
    });
    console.log("X1X ATA exists:", x1xAtaExists);

    const tx = new Transaction();

    // Memo — on-chain proof
    tx.add(new TransactionInstruction({
      programId: MEMO_PROGRAM,
      keys: [{ pubkey: wk, isSigner: true, isWritable: false }],
      data: new TextEncoder().encode(
        `MoltGunner Wave ${waveNum} Clear\n` +
        `Burn ${agiEst} AGI → Mint ${x1xEst} X1X\n` +
        `claim_wave_gunner(${waveNum})\n` +
        `Deflationary game rewards on X1 Blockchain`
      )
    }));

    // Create X1X ATA if needed
    if (!x1xAtaExists) {
      console.log("Adding X1X ATA creation instruction");
      tx.add(createAssociatedTokenAccountInstruction(wk, x1xAta, wk, xm, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID));
    }

    // Single claim_wave instruction — exactly like MoltRunner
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
    const { blockhash } = await connection.getLatestBlockhash("processed");
    tx.recentBlockhash = blockhash;

    const signed = await wallet.signTransaction(tx);
    console.log("TX signed, sending...");
    setStatus("Sending...");
    const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true, maxRetries: 5 });
    console.log("TX sent:", sig);
    setStatus(`Confirming: ${sig.slice(0,8)}...`);

    // Poll for confirmation — X1 RPC hangs on confirmTransaction
    let confirmed = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      await new Promise(r => setTimeout(r, 2000));
      try {
        const { value } = await connection.getSignatureStatuses([sig]);
        const s = value && value[0];
        if (s && s.err) {
          console.error("TX failed on-chain:", s.err);
          // Decode Anchor errors
          const errStr = JSON.stringify(s.err);
          const hexMatch = errStr.match(/0x([0-9a-f]+)/i);
          const anchorErrors = {
            6000: "Invalid jumps", 6001: "Too many jumps",
            6002: "Math overflow", 6003: "Max X1X supply exceeded",
            6005: "No active session — start game first",
            6006: "Session already claimed", 6008: "Play time too short",
            6009: "Session cooldown — wait 30s"
          };
          if (hexMatch) {
            const code = parseInt(hexMatch[1], 16);
            const desc = anchorErrors[code] || `Program error ${code}`;
            showToast(`Error: ${desc}`);
          } else {
            showToast("Transaction failed on-chain");
          }
          return false;
        }
        if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) {
          confirmed = true;
          break;
        }
      } catch(e) { /* retry */ }
    }
    if (!confirmed) {
      showToast("TX sent but confirmation timed out — check explorer");
      return false;
    }

    console.log("=== CLAIM SUCCESS ===", sig);
    x1xAtaExists = true;
    game._lastClaimSig = sig;
    showToast(`✓ Burned ${agiEst} AGI → Minted ${x1xEst} X1X!`);
    return true;
  } catch (e) {
    console.error("Claim error:", e);
    console.error("Error logs:", e.logs || "none");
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

  // Shared helper functions for all levels
  function plat(cx, cw, row) { fillTiles(cx, row, cw, 1, TILE_PLATFORM); }
  function shelf(cx, cw, row) {
    fillTiles(cx, row, cw, 1, TILE_PLATFORM);
    if (!_shelves) _shelves = [];
    _shelves.push({ col: cx, width: cw, row: row });
  }
  function vine(cx, fromRow, toRow) {
    for (let r = fromRow; r <= toRow; r++) {
      if (r >= 0 && r < rows && cx >= 0 && cx < cols) grid[r][cx] = TILE_VINE;
    }
  }

  if (lvl === 1) {
  // ═══ LEVEL 1: ALIEN JUNGLE ═══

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

  // ═══ LEVEL 1: NEON JUNGLE ═══
  // TIER 1: Ground at G — solid with pits. TIER 2: Shelves at G-3 — pass-through.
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

  // ═══ TIER 2: Upper shelf at G-6 — thin platform, open air below ═══
  // shelf() = grass top + 2 tiles dirt + empty below. Jumpable from Tier 1.

  // Zone A-B: no Tier 2 (intro, learn ground first)

  // Zone C: first upper shelf (85-120)
  shelf(50, 80, G-3);        // first upper run — intro area
  // gap (130-140)
  shelf(141, 100, G-3);      // second upper run — long stretch
  // gap (241-250)
  shelf(251, 100, G-3);      // third upper run
  // gap (351-360)
  shelf(361, 100, G-3);      // fortress approach upper
  // gap (461-470)
  shelf(471, 90, G-3);       // post-boss upper
  // gap (561-570)
  shelf(571, 100, G-3);      // deep jungle upper
  // gap (671-680)
  shelf(681, 100, G-3);      // ancient ruins upper
  // gap (781-790)
  shelf(791, 100, G-3);      // final stretch upper

  // ═══ TIER 3: High shelf at G-7 — staggered from Tier 2, jump up from Tier 2 ═══
  shelf(90, 90, G-7);        // first high run — offset from tier 2
  // gap
  shelf(200, 90, G-7);       // second high
  // gap
  shelf(310, 90, G-7);       // third high
  // gap
  shelf(420, 90, G-7);       // fourth high
  // gap
  shelf(530, 90, G-7);       // fifth high
  // gap
  shelf(650, 90, G-7);       // sixth high
  // gap
  shelf(760, 80, G-7);       // final high — shorter, near boss

  // ═══ SKY PLATFORMS at G-10 — placed WITH PURPOSE ═══
  // Over pits: aerial route across danger (pits at 75, 134, 308, 397, 557, 646)
  plat(73, 10, G-10);    // over first pit — hop across from tier 3
  plat(132, 10, G-10);   // over second pit
  plat(306, 10, G-10);   // over third pit
  plat(555, 10, G-10);   // over fifth pit
  plat(644, 10, G-10);   // over sixth pit
  // At tier 3 gaps: bridge the gaps between tier 3 shelves
  plat(185, 8, G-10);    // bridge gap between tier3 shelf 1→2
  plat(395, 8, G-10);    // bridge gap between tier3 shelf 3→4
  plat(620, 8, G-10);    // bridge gap between tier3 shelf 5→6

  // ═══ HIGH PLATFORMS at G-13 — next to vines, reward climbing ═══
  plat(170, 8, G-13);    // vine at 169 — climb up, step right
  plat(320, 8, G-13);    // vine at 319
  plat(450, 8, G-13);    // vine at 449
  plat(580, 8, G-13);    // vine at 579
  plat(700, 8, G-13);    // vine at 699

  // ═══ CANOPY PLATFORMS at G-16 — above high plats, highest reward ═══
  plat(172, 8, G-16);    // above vine 169 chain
  plat(452, 8, G-16);    // above vine 449 chain
  plat(702, 8, G-16);    // above vine 699 chain

  // ═══ VINES — ground to high platforms, full climb ═══
  // Each vine runs from G-13 all the way down to G (ground), placed next to a high platform
  // Vines run ceiling to ground, placed next to high platforms
  // Player can climb from ground all the way to canopy (G-16)
  vine(169, 0, G);   // next to high plat 170 + canopy 172
  vine(319, 0, G);   // next to high plat 320
  vine(449, 0, G);   // next to high plat 450 + canopy 452
  vine(579, 0, G);   // next to high plat 580
  vine(699, 0, G);   // next to high plat 700 + canopy 702

  // Old vine array removed — using sparse vines from level design above

  return { grid, cols, rows, width:cols*T, bossX:860*T, lvl, shelves: _shelves,
    turrets:[
      {col:70,row:G-4,hp:3,maxHp:3,cooldown:2.5,_timer:1},
      {col:180,row:G-6,hp:3,maxHp:3,cooldown:2.0,_timer:1.5},
      {col:300,row:G-3,hp:3,maxHp:3,cooldown:2.0,_timer:1},
      {col:378,row:G-6,hp:4,maxHp:4,cooldown:1.8,_timer:1},
      {col:430,row:G-10,hp:4,maxHp:4,cooldown:1.5,_timer:1},
    ],
    decorVines:[],
    floatingPickups:[
      // Over-pit platforms (G-10) — basic weapons, reward aerial play
      {col:77,row:G-11},{col:310,row:G-11},{col:559,row:G-11},
      // Bridge platforms (G-10) — mid-tier weapons
      {col:189,row:G-11},{col:399,row:G-11},{col:624,row:G-11},
      // Vine platforms (G-13) — great weapons, reward climbing
      {col:173,row:G-14},{col:323,row:G-14},{col:583,row:G-14},
      // Canopy (G-16) — best loot: lasers and life
      {col:175,row:G-17},{col:455,row:G-17},{col:705,row:G-17},
    ],
  };


  } else if (lvl === 2) {
  // ═══ LEVEL 2: JUNGLE CANOPY ═══
  // Action moves UP. Sparse ground with wide death gaps forces players onto
  // elevated canopy platforms and rope bridges high above the jungle floor.
  // Treetop villages, rope bridges between massive trees, hanging platforms.

  // ── TIER 1: Ground with gaps — every gap has a bridge or platform crossing ──
  ground(0, 40, G);          // starting island
  // gap (40-47)
  bridge(40, 8, G);          // rope bridge across
  ground(48, 35, G);         // second island
  // gap (83-89)
  bridge(83, 7, G);          // rope bridge
  ground(90, 30, G);         // third island under vine
  // gap (120-126)
  bridge(120, 7, G);
  ground(127, 35, G);        // mid-section ground
  // gap (162-168)
  bridge(162, 7, G);
  ground(169, 30, G);
  // gap (199-205)
  bridge(199, 7, G);
  ground(206, 35, G);
  // gap (241-247)
  bridge(241, 7, G);
  ground(248, 30, G);
  // gap (278-284)
  bridge(278, 7, G);
  ground(285, 35, G);
  // gap (320-326)
  bridge(320, 7, G);
  ground(327, 30, G);
  // gap (357-364)
  bridge(357, 8, G);
  ground(365, 35, G);
  // gap (400-406)
  bridge(400, 7, G);
  ground(407, 30, G);
  // gap (437-443)
  bridge(437, 7, G);
  ground(444, 35, G);
  // gap (479-485)
  bridge(479, 7, G);
  ground(486, 30, G);
  // gap (516-522)
  bridge(516, 7, G);
  ground(523, 35, G);
  // gap (558-564)
  bridge(558, 7, G);
  ground(565, 30, G);
  // gap (595-601)
  bridge(595, 7, G);
  ground(602, 35, G);
  // gap (637-643)
  bridge(637, 7, G);
  ground(644, 30, G);
  // gap (674-680)
  bridge(674, 7, G);
  ground(681, 35, G);
  // gap (716-722)
  bridge(716, 7, G);
  ground(723, 30, G);
  // gap (753-759)
  bridge(753, 7, G);
  ground(760, 30, G);
  ground(830, 60, G);        // boss ground (safety net)

  // ── TIER 2: Lower canopy at G-3 — MAIN gameplay layer ──
  // Wide rope bridges and platforms — this is where most action happens
  shelf(10, 50, G-3);        // starting canopy — generous
  bridge(60, 8, G-3);        // rope bridge connecting
  shelf(68, 60, G-3);        // long canopy walkway
  // gap (128-139)
  shelf(140, 55, G-3);       // second canopy section
  bridge(195, 6, G-3);       // rope bridge
  shelf(201, 65, G-3);       // third — longest canopy run
  // gap (266-279)
  shelf(280, 60, G-3);       // fourth canopy section
  bridge(340, 6, G-3);       // rope bridge
  shelf(346, 55, G-3);       // fifth
  // gap (401-414)
  shelf(415, 60, G-3);       // sixth canopy section
  bridge(475, 6, G-3);       // rope bridge
  shelf(481, 55, G-3);       // seventh
  // gap (536-549)
  shelf(550, 60, G-3);       // eighth
  bridge(610, 6, G-3);       // rope bridge
  shelf(616, 55, G-3);       // ninth
  // gap (671-684)
  shelf(685, 60, G-3);       // tenth — approach to boss
  bridge(745, 6, G-3);       // rope bridge
  shelf(751, 70, G-3);       // pre-boss canopy

  // ── TIER 3: Upper canopy at G-7 — staggered, reward exploration ──
  shelf(30, 50, G-7);        // above starting area
  shelf(100, 55, G-7);       // offset from tier 2
  // gap
  shelf(180, 50, G-7);
  shelf(260, 55, G-7);
  // gap
  shelf(340, 50, G-7);
  shelf(430, 55, G-7);
  // gap
  shelf(510, 50, G-7);
  shelf(600, 55, G-7);
  // gap
  shelf(690, 50, G-7);
  shelf(780, 55, G-7);       // high approach to boss

  // ── SKY PLATFORMS at G-10 — bridges between tier 3 gaps ──
  plat(82, 10, G-10);        // bridge tier3 gap 1
  plat(162, 10, G-10);       // bridge tier3 gap 2
  plat(240, 10, G-10);       // over wide ground gap
  plat(322, 10, G-10);       // bridge tier3 gap 3
  plat(410, 10, G-10);       // bridge tier3 gap 4
  plat(492, 10, G-10);       // bridge tier3 gap 5
  plat(582, 10, G-10);       // bridge tier3 gap 6
  plat(672, 10, G-10);       // bridge tier3 gap 7
  plat(762, 10, G-10);       // near boss high route

  // ── HIGH PLATFORMS at G-13 — vine destinations, best gear ──
  plat(120, 8, G-13);        // vine at 119
  plat(290, 8, G-13);        // vine at 289
  plat(460, 8, G-13);        // vine at 459
  plat(630, 8, G-13);        // vine at 629
  plat(760, 8, G-13);        // vine at 759

  // ── CANOPY TOP at G-16 — highest reward, above vines ──
  plat(122, 8, G-16);        // above vine 119
  plat(462, 8, G-16);        // above vine 459
  plat(762, 8, G-16);        // above vine 759

  // ── VINES — full height, placed next to high platforms ──
  // Vines are the primary vertical connector in canopy level
  vine(119, 0, G);           // next to high plat 120 + canopy 122
  vine(289, 0, G);           // next to high plat 290
  vine(459, 0, G);           // next to high plat 460 + canopy 462
  vine(629, 0, G);           // next to high plat 630
  vine(759, 0, G);           // next to high plat 760 + canopy 762
  // Extra vines for vertical flow between tiers
  vine(55, G-7, G);          // ground to tier 3 early
  vine(200, G-7, G);         // mid-level connector
  vine(400, G-7, G);         // mid-level connector
  vine(550, G-7, G);         // late connector
  vine(700, G-7, G);         // pre-boss connector

  return { grid, cols, rows, width:cols*T, bossX:850*T, lvl, shelves: _shelves,
    turrets:[
      // 6 turrets — harder than level 1's 5, shorter cooldowns
      {col:95,row:G-4,hp:4,maxHp:4,cooldown:1.8,_timer:1},
      {col:210,row:G-8,hp:4,maxHp:4,cooldown:1.6,_timer:1.5},
      {col:350,row:G-4,hp:4,maxHp:4,cooldown:1.6,_timer:1},
      {col:490,row:G-8,hp:5,maxHp:5,cooldown:1.4,_timer:1},
      {col:640,row:G-4,hp:5,maxHp:5,cooldown:1.3,_timer:1},
      {col:780,row:G-8,hp:5,maxHp:5,cooldown:1.2,_timer:0.8},
    ],
    decorVines:[],
    floatingPickups:[
      // Sky platforms (G-10) — basic pickups, reward canopy play
      {col:86,row:G-11},{col:244,row:G-11},{col:496,row:G-11},
      // Bridge/gap platforms (G-10)
      {col:166,row:G-11},{col:414,row:G-11},{col:676,row:G-11},
      // Vine platforms (G-13) — great weapons
      {col:123,row:G-14},{col:463,row:G-14},{col:763,row:G-14},
      // Canopy top (G-16) — best loot: lasers and life
      {col:125,row:G-17},{col:465,row:G-17},{col:765,row:G-17},
    ],
  };

  } else if (lvl === 3) {
  // ═══ LEVEL 3: JUNGLE RIVER ═══
  // Follows a jungle river. Ground broken by water (death pits).
  // Fallen logs and stone bridges cross the water. Rocky outcrops
  // and ancient ruins overgrown with jungle create elevated areas.
  // More horizontal than level 2, but water crossings add tension.

  // ── TIER 1: Ground with river crossings — every water gap has a crossing ──
  ground(0, 55, G);            // starting riverbank
  // water (55-61)
  bridge(55, 7, G);            // fallen log crossing
  ground(62, 40, G);           // island
  // water (102-108)
  bridge(102, 7, G);           // stone bridge
  ground(109, 50, G);          // wide bank with ruins
  // water (159-166)
  bridge(159, 8, G);           // long log crossing
  ground(167, 35, G);          // narrow island
  // water (202-209)
  bridge(202, 8, G);           // rope bridge
  ground(210, 55, G);          // large bank — mid-section
  // water (265-272)
  bridge(265, 8, G);           // stone bridge
  ground(273, 40, G);          // rocky outcrop
  // water (313-320)
  bridge(313, 8, G);           // fallen tree
  ground(321, 50, G);          // ruins area
  // water (371-378)
  bridge(371, 8, G);           // stone crossing
  ground(379, 35, G);          // narrow bank
  // water (414-421)
  bridge(414, 8, G);           // log bridge
  ground(422, 55, G);          // wide area — approach
  // water (477-484)
  bridge(477, 8, G);           // stone bridge
  ground(485, 40, G);          // island
  // water (525-532)
  bridge(525, 8, G);           // rope bridge
  ground(533, 50, G);          // large bank
  // water (583-590)
  bridge(583, 8, G);           // fallen tree
  ground(591, 40, G);          // outcrop
  // water (631-638)
  bridge(631, 8, G);           // stone crossing
  ground(639, 50, G);          // ruins bank
  // water (689-696)
  bridge(689, 8, G);           // log bridge
  ground(697, 40, G);          // narrow island
  // water (737-744)
  bridge(737, 8, G);           // final crossing
  ground(745, 45, G);          // pre-boss bank
  bridge(790, 40, G);          // bridge to boss arena — no death gap
  ground(830, 70, G);          // boss arena — extra wide for safety

  // ── TIER 2: Rocky shelves at G-3 — ruins and outcrops above riverbank ──
  shelf(15, 55, G-3);          // starting ruins shelf
  bridge(70, 6, G-3);          // rope bridge between ruins
  shelf(76, 50, G-3);          // second shelf
  // gap (126-139)
  shelf(140, 60, G-3);         // large ruin shelf
  bridge(200, 6, G-3);         // rope bridge
  shelf(206, 55, G-3);         // overgrown shelf
  // gap (261-274)
  shelf(275, 55, G-3);         // stone outcrop shelf
  bridge(330, 6, G-3);         // rope bridge
  shelf(336, 60, G-3);         // ruins walkway
  // gap (396-409)
  shelf(410, 55, G-3);         // elevated bank
  bridge(465, 6, G-3);         // rope bridge
  shelf(471, 60, G-3);         // large shelf
  // gap (531-544)
  shelf(545, 55, G-3);         // rocky outcrop
  bridge(600, 6, G-3);         // rope bridge
  shelf(606, 55, G-3);         // ruin shelf
  // gap (661-674)
  shelf(675, 60, G-3);         // pre-boss upper
  bridge(735, 6, G-3);         // rope bridge
  shelf(741, 55, G-3);         // final shelf

  // ── TIER 3: Upper ruins at G-7 — staggered, ancient platforms ──
  shelf(40, 50, G-7);          // first upper ruin
  shelf(120, 55, G-7);         // second
  // gap
  shelf(210, 50, G-7);         // third
  shelf(300, 55, G-7);         // fourth
  // gap
  shelf(390, 50, G-7);         // fifth
  shelf(480, 55, G-7);         // sixth
  // gap
  shelf(570, 50, G-7);         // seventh
  shelf(660, 55, G-7);         // eighth
  // gap
  shelf(750, 50, G-7);         // final high — near boss

  // ── SKY PLATFORMS at G-10 — bridges between tier 3 gaps ──
  plat(53, 10, G-10);          // over first water crossing
  plat(100, 10, G-10);         // bridge tier3 gap 1
  plat(185, 10, G-10);         // bridge tier3 gap 2
  plat(265, 10, G-10);         // over mid water
  plat(358, 10, G-10);         // bridge tier3 gap 3
  plat(445, 10, G-10);         // bridge tier3 gap 4
  plat(537, 10, G-10);         // bridge tier3 gap 5
  plat(625, 10, G-10);         // bridge tier3 gap 6
  plat(720, 10, G-10);         // near boss high route

  // ── HIGH PLATFORMS at G-13 — vine destinations, best gear ──
  plat(150, 8, G-13);          // vine at 149
  plat(310, 8, G-13);          // vine at 309
  plat(440, 8, G-13);          // vine at 439
  plat(590, 8, G-13);          // vine at 589
  plat(730, 8, G-13);          // vine at 729

  // ── CANOPY TOP at G-16 — highest reward ──
  plat(152, 8, G-16);          // above vine 149
  plat(442, 8, G-16);          // above vine 439
  plat(732, 8, G-16);          // above vine 729

  // ── VINES — full height, placed next to high platforms ──
  vine(149, 0, G);             // next to high plat 150 + canopy 152
  vine(309, 0, G);             // next to high plat 310
  vine(439, 0, G);             // next to high plat 440 + canopy 442
  vine(589, 0, G);             // next to high plat 590
  vine(729, 0, G);             // next to high plat 730 + canopy 732
  // Extra vines for vertical flow
  vine(80, G-7, G);            // ground to tier 3 early
  vine(250, G-7, G);           // mid connector
  vine(420, G-7, G);           // mid connector
  vine(600, G-7, G);           // late connector
  vine(700, G-7, G);           // pre-boss connector

  return { grid, cols, rows, width:cols*T, bossX:860*T, lvl, shelves: _shelves,
    turrets:[
      // 7 turrets — harder than level 2's 6, tighter cooldowns (1.0-1.6s)
      {col:80,row:G-4,hp:4,maxHp:4,cooldown:1.6,_timer:1},
      {col:175,row:G-8,hp:4,maxHp:4,cooldown:1.5,_timer:1.5},
      {col:290,row:G-4,hp:5,maxHp:5,cooldown:1.4,_timer:1},
      {col:400,row:G-8,hp:5,maxHp:5,cooldown:1.3,_timer:1},
      {col:520,row:G-4,hp:5,maxHp:5,cooldown:1.2,_timer:0.8},
      {col:650,row:G-8,hp:5,maxHp:5,cooldown:1.1,_timer:1},
      {col:770,row:G-4,hp:6,maxHp:6,cooldown:1.0,_timer:0.5},
    ],
    decorVines:[],
    floatingPickups:[
      // Sky platforms (G-10) — basic pickups, reward aerial play
      {col:57,row:G-11},{col:269,row:G-11},{col:541,row:G-11},
      // Bridge platforms (G-10)
      {col:189,row:G-11},{col:449,row:G-11},{col:724,row:G-11},
      // Vine platforms (G-13) — great weapons
      {col:153,row:G-14},{col:443,row:G-14},{col:733,row:G-14},
      // Canopy top (G-16) — best loot: lasers and life
      {col:155,row:G-17},{col:445,row:G-17},{col:735,row:G-17},
    ],
  };

  } else if (lvl === 4) {
  // ═══ LEVEL 4: ANCIENT TEMPLE ═══
  // Crumbling ruins deep in the jungle. Stone platforms, collapsed pillars,
  // hidden chambers. More maze-like — multiple paths through the ruins.
  // Tight corridors mixed with open courtyards.

  // ── TIER 1: Ground — stone platforms with short gaps, all bridged ──
  ground(0, 50, G);            // temple entrance
  // gap (50-55)
  bridge(50, 6, G);            // stone bridge
  ground(56, 45, G);           // first courtyard
  // gap (101-106)
  bridge(101, 6, G);           // collapsed pillar crossing
  ground(107, 40, G);          // corridor
  // gap (147-153)
  bridge(147, 7, G);           // stone arch
  ground(154, 50, G);          // grand hall
  // gap (204-210)
  bridge(204, 7, G);           // fallen column
  ground(211, 40, G);          // inner sanctum approach
  // gap (251-257)
  bridge(251, 7, G);           // stone slab
  ground(258, 45, G);          // inner sanctum
  // gap (303-309)
  bridge(303, 7, G);           // pillar bridge
  ground(310, 50, G);          // treasure room
  // gap (360-366)
  bridge(360, 7, G);           // crumbling walkway
  ground(367, 40, G);          // collapsed wing
  // gap (407-413)
  bridge(407, 7, G);           // stone crossing
  ground(414, 50, G);          // ritual chamber
  // gap (464-470)
  bridge(464, 7, G);           // ancient bridge
  ground(471, 40, G);          // gallery
  // gap (511-517)
  bridge(511, 7, G);           // pillar hop
  ground(518, 45, G);          // upper temple
  // gap (563-569)
  bridge(563, 7, G);           // stone span
  ground(570, 40, G);          // antechamber
  // gap (610-616)
  bridge(610, 7, G);           // collapsed arch
  ground(617, 50, G);          // throne approach
  // gap (667-673)
  bridge(667, 7, G);           // final crossing
  ground(674, 40, G);          // throne room entrance
  // gap (714-720)
  bridge(714, 7, G);           // pillar bridge
  ground(721, 40, G);          // pre-boss
  bridge(761, 40, G);          // safe bridge to boss
  ground(801, 90, G);          // boss arena — extra wide

  // ── TIER 2: Ruined walkways at G-3 ──
  shelf(20, 50, G-3);          // entrance upper
  bridge(70, 6, G-3);          // rope bridge
  shelf(76, 55, G-3);          // first corridor upper
  // gap (131-144)
  shelf(145, 55, G-3);         // grand hall upper
  bridge(200, 6, G-3);         // bridge
  shelf(206, 50, G-3);         // sanctum upper
  // gap (256-274)
  shelf(275, 55, G-3);         // treasure room upper
  bridge(330, 6, G-3);         // bridge
  shelf(336, 50, G-3);         // collapsed wing upper
  // gap (386-409)
  shelf(410, 55, G-3);         // ritual chamber upper
  bridge(465, 6, G-3);         // bridge
  shelf(471, 50, G-3);         // gallery upper
  // gap (521-544)
  shelf(545, 55, G-3);         // upper temple walkway
  bridge(600, 6, G-3);         // bridge
  shelf(606, 50, G-3);         // antechamber upper
  // gap (656-674)
  shelf(675, 55, G-3);         // throne room upper
  bridge(730, 6, G-3);         // bridge
  shelf(736, 50, G-3);         // pre-boss upper

  // ── TIER 3: Upper temple chambers at G-7 ──
  shelf(40, 50, G-7);
  shelf(120, 50, G-7);
  // gap
  shelf(200, 55, G-7);
  shelf(290, 50, G-7);
  // gap
  shelf(380, 50, G-7);
  shelf(470, 55, G-7);
  // gap
  shelf(560, 50, G-7);
  shelf(650, 55, G-7);
  // gap
  shelf(740, 50, G-7);

  // ── SKY PLATFORMS at G-10 ──
  plat(95, 10, G-10);
  plat(175, 10, G-10);
  plat(260, 10, G-10);
  plat(350, 10, G-10);
  plat(440, 10, G-10);
  plat(530, 10, G-10);
  plat(620, 10, G-10);
  plat(710, 10, G-10);

  // ── HIGH PLATFORMS at G-13 ──
  plat(140, 8, G-13);          // vine at 139
  plat(310, 8, G-13);          // vine at 309
  plat(470, 8, G-13);          // vine at 469
  plat(620, 8, G-13);          // vine at 619
  plat(750, 8, G-13);          // vine at 749

  // ── CANOPY TOP at G-16 ──
  plat(142, 8, G-16);
  plat(472, 8, G-16);
  plat(752, 8, G-16);

  // ── VINES ──
  vine(139, 0, G);
  vine(309, 0, G);
  vine(469, 0, G);
  vine(619, 0, G);
  vine(749, 0, G);
  // Extra connectors
  vine(75, G-7, G);
  vine(250, G-7, G);
  vine(430, G-7, G);
  vine(580, G-7, G);
  vine(700, G-7, G);

  return { grid, cols, rows, width:cols*T, bossX:860*T, lvl, shelves: _shelves,
    turrets:[
      // 8 turrets — cooldowns 0.9-1.5s
      {col:90,row:G-4,hp:5,maxHp:5,cooldown:1.5,_timer:1},
      {col:190,row:G-8,hp:5,maxHp:5,cooldown:1.4,_timer:1.5},
      {col:300,row:G-4,hp:5,maxHp:5,cooldown:1.3,_timer:1},
      {col:400,row:G-8,hp:5,maxHp:5,cooldown:1.2,_timer:1},
      {col:500,row:G-4,hp:6,maxHp:6,cooldown:1.1,_timer:0.8},
      {col:600,row:G-8,hp:6,maxHp:6,cooldown:1.0,_timer:1},
      {col:700,row:G-4,hp:6,maxHp:6,cooldown:0.9,_timer:0.5},
      {col:770,row:G-8,hp:6,maxHp:6,cooldown:0.9,_timer:0.8},
    ],
    decorVines:[],
    floatingPickups:[
      {col:99,row:G-11},{col:264,row:G-11},{col:534,row:G-11},
      {col:179,row:G-11},{col:444,row:G-11},{col:714,row:G-11},
      {col:143,row:G-14},{col:473,row:G-14},{col:753,row:G-14},
      {col:145,row:G-17},{col:475,row:G-17},{col:755,row:G-17},
    ],
  };

  } else if (lvl === 5) {
  // ═══ LEVEL 5: VOLCANIC RIFT ═══
  // The jungle floor has cracked open to reveal volcanic vents.
  // Lava pits (death gaps), steam geysers, obsidian platforms.
  // The most dangerous level — tightest platforming, most enemies.

  // ── TIER 1: Ground — narrow volcanic rock with lava gaps, all bridged ──
  ground(0, 40, G);            // rift entrance
  // lava (40-46)
  bridge(40, 7, G);            // obsidian bridge
  ground(47, 35, G);           // volcanic shelf
  // lava (82-88)
  bridge(82, 7, G);            // rock bridge
  ground(89, 30, G);           // narrow ledge
  // lava (119-126)
  bridge(119, 8, G);           // wide bridge
  ground(127, 35, G);          // caldera rim
  // lava (162-169)
  bridge(162, 8, G);           // basalt crossing
  ground(170, 30, G);          // vent platform
  // lava (200-207)
  bridge(200, 8, G);           // obsidian span
  ground(208, 40, G);          // wide basalt shelf
  // lava (248-255)
  bridge(248, 8, G);           // stone bridge
  ground(256, 35, G);          // magma channel edge
  // lava (291-298)
  bridge(291, 8, G);           // crossing
  ground(299, 30, G);          // narrow ridge
  // lava (329-336)
  bridge(329, 8, G);           // basalt bridge
  ground(337, 40, G);          // wide plateau
  // lava (377-384)
  bridge(377, 8, G);           // obsidian crossing
  ground(385, 35, G);          // volcanic shelf
  // lava (420-427)
  bridge(420, 8, G);           // rock span
  ground(428, 30, G);          // narrow ledge
  // lava (458-465)
  bridge(458, 8, G);           // bridge
  ground(466, 40, G);          // magma viewing platform
  // lava (506-513)
  bridge(506, 8, G);           // crossing
  ground(514, 35, G);          // rift edge
  // lava (549-556)
  bridge(549, 8, G);           // basalt bridge
  ground(557, 30, G);          // narrow ridge
  // lava (587-594)
  bridge(587, 8, G);           // obsidian span
  ground(595, 40, G);          // wide shelf
  // lava (635-642)
  bridge(635, 8, G);           // crossing
  ground(643, 35, G);          // caldera approach
  // lava (678-685)
  bridge(678, 8, G);           // bridge
  ground(686, 30, G);          // narrow ledge
  // lava (716-723)
  bridge(716, 8, G);           // final crossing
  ground(724, 35, G);          // pre-boss
  bridge(759, 45, G);          // safe bridge to boss
  ground(804, 90, G);          // boss arena — extra wide

  // ── TIER 2: Obsidian shelves at G-3 ──
  shelf(10, 45, G-3);          // entrance upper
  bridge(55, 6, G-3);
  shelf(61, 50, G-3);
  // gap (111-124)
  shelf(125, 50, G-3);
  bridge(175, 6, G-3);
  shelf(181, 55, G-3);
  // gap (236-249)
  shelf(250, 50, G-3);
  bridge(300, 6, G-3);
  shelf(306, 55, G-3);
  // gap (361-379)
  shelf(380, 50, G-3);
  bridge(430, 6, G-3);
  shelf(436, 55, G-3);
  // gap (491-509)
  shelf(510, 50, G-3);
  bridge(560, 6, G-3);
  shelf(566, 55, G-3);
  // gap (621-639)
  shelf(640, 50, G-3);
  bridge(690, 6, G-3);
  shelf(696, 55, G-3);

  // ── TIER 3: High volcanic outcrops at G-7 ──
  shelf(35, 45, G-7);
  shelf(110, 50, G-7);
  // gap
  shelf(195, 50, G-7);
  shelf(280, 50, G-7);
  // gap
  shelf(370, 50, G-7);
  shelf(460, 50, G-7);
  // gap
  shelf(545, 50, G-7);
  shelf(630, 50, G-7);
  // gap
  shelf(720, 45, G-7);

  // ── SKY PLATFORMS at G-10 ──
  plat(80, 10, G-10);
  plat(165, 10, G-10);
  plat(255, 10, G-10);
  plat(345, 10, G-10);
  plat(435, 10, G-10);
  plat(525, 10, G-10);
  plat(610, 10, G-10);
  plat(700, 10, G-10);

  // ── HIGH PLATFORMS at G-13 ──
  plat(130, 8, G-13);          // vine at 129
  plat(290, 8, G-13);          // vine at 289
  plat(450, 8, G-13);          // vine at 449
  plat(600, 8, G-13);          // vine at 599
  plat(730, 8, G-13);          // vine at 729

  // ── CANOPY TOP at G-16 ──
  plat(132, 8, G-16);
  plat(452, 8, G-16);
  plat(732, 8, G-16);

  // ── VINES ──
  vine(129, 0, G);
  vine(289, 0, G);
  vine(449, 0, G);
  vine(599, 0, G);
  vine(729, 0, G);
  // Extra connectors
  vine(65, G-7, G);
  vine(230, G-7, G);
  vine(410, G-7, G);
  vine(570, G-7, G);
  vine(680, G-7, G);

  return { grid, cols, rows, width:cols*T, bossX:860*T, lvl, shelves: _shelves,
    turrets:[
      // 9 turrets — cooldowns 0.8-1.4s (hardest)
      {col:75,row:G-4,hp:5,maxHp:5,cooldown:1.4,_timer:1},
      {col:170,row:G-8,hp:5,maxHp:5,cooldown:1.3,_timer:1.5},
      {col:270,row:G-4,hp:6,maxHp:6,cooldown:1.2,_timer:1},
      {col:370,row:G-8,hp:6,maxHp:6,cooldown:1.1,_timer:1},
      {col:460,row:G-4,hp:6,maxHp:6,cooldown:1.0,_timer:0.8},
      {col:550,row:G-8,hp:6,maxHp:6,cooldown:0.9,_timer:1},
      {col:640,row:G-4,hp:7,maxHp:7,cooldown:0.9,_timer:0.5},
      {col:720,row:G-8,hp:7,maxHp:7,cooldown:0.8,_timer:0.8},
      {col:760,row:G-4,hp:7,maxHp:7,cooldown:0.8,_timer:0.3},
    ],
    decorVines:[],
    floatingPickups:[
      {col:84,row:G-11},{col:259,row:G-11},{col:529,row:G-11},
      {col:169,row:G-11},{col:439,row:G-11},{col:704,row:G-11},
      {col:133,row:G-14},{col:453,row:G-14},{col:733,row:G-14},
      {col:135,row:G-17},{col:455,row:G-17},{col:735,row:G-17},
    ],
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
  combo: 0,        // current kill streak
  comboTimer: 0,   // resets combo after 2s of no kills
  miniBossSpawned: false,
  miniBossKillThreshold: 25,  // halfway point for wave 1 (40 total)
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
  shieldTimer: 0,
  shieldHits: 0,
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
  if (game.state === 'waveComplete' && e.code === 'Enter') advanceToNextWave();
  if (game.state === 'gameOver' && e.code === 'Enter') resetGame();
  if (game.state === 'continue') {
    if (e.code === 'KeyY' || e.code === 'Enter') { continueGame(); e.preventDefault(); }
    if (e.code === 'KeyN' || e.code === 'Escape') { declineContinue(); e.preventDefault(); }
  }
  // Pause toggle
  if (e.code === 'Escape' && (game.state === 'playing' || game.state === 'paused')) {
    if (game.state === 'playing') { game.state = 'paused'; stopMusic(); }
    else { game.state = 'playing'; startMusic(); }
  }
  if (game.state === 'playing') e.preventDefault();
});
document.addEventListener('keyup', e => { keys[e.code] = false; });
canvas.addEventListener('mousedown', () => { mouseDown = true; if (game.state === 'title') startGame().catch(e => console.error('[MoltGunner] startGame error:', e)); });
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
  if (ui.lives) ui.lives.textContent = '❤️'.repeat(Math.max(0, game.lives));
  if (ui.wave) ui.wave.textContent = `Wave ${game.wave}`;
  if (ui.score) ui.score.textContent = game.score.toLocaleString();
  if (ui.kills) ui.kills.textContent = `${game.kills}/${game.killTarget}`;
  const progFill = document.getElementById('hud-progress-fill');
  if (progFill) progFill.style.width = Math.min(100, (game.kills / game.killTarget) * 100) + '%';
  if (ui.agi) ui.agi.textContent = game.totalAgiBurned;
  if (ui.x1x) ui.x1x.textContent = game.totalX1xMinted;
  if (ui.weapon) {
    const w = player.weapon;
    const shieldStr = game.shieldTimer > 0 && game.shieldHits > 0 ? ` | 🛡️×${game.shieldHits}` : '';
    ui.weapon.textContent = (w === 'spread' ? '🔫 SPREAD' : w === 'rapid' ? '🔫 RAPID' : w === 'laser' ? '🔫 LASER' : '🔫') + shieldStr;
    ui.weapon.style.color = w === 'spread' ? '#ff44ff' : w === 'rapid' ? '#44ffff' : w === 'laser' ? '#ff4444' : '#aaa';
  }
}
function setStatus(msg) { if (ui.status) ui.status.textContent = msg; }
function showOverlay(title, sub, btn) {
  if (ui.overlay) ui.overlay.classList.remove('hidden');
  if (ui.overlayTitle) ui.overlayTitle.textContent = title;
  if (ui.overlaySubtitle) ui.overlaySubtitle.textContent = sub;
  if (ui.startBtn) ui.startBtn.classList.toggle('hidden', btn !== 'start');
  if (ui.claimBtn) ui.claimBtn.classList.toggle('hidden', btn !== 'claim' && btn !== 'next');
  const contBtn = document.getElementById('btn-continue');
  if (contBtn) contBtn.classList.toggle('hidden', btn !== 'continue');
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
async function startSessionGunnerOnChain() {
  if (CONFIG.mode === "mock" || !CONFIG.gameProgramId) return true;
  try {
    if (!statePda || !sessionPda) return true;
    const wk = wallet.publicKey instanceof PublicKey ? wallet.publicKey : new PublicKey(wallet.publicKey.toString());
    const tx = new Transaction();
    tx.add(new TransactionInstruction({
      programId: new PublicKey(CONFIG.gameProgramId),
      keys: [
        { pubkey: statePda, isSigner: false, isWritable: false },
        { pubkey: sessionPda, isSigner: false, isWritable: true },
        { pubkey: wk, isSigner: true, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: new Uint8Array([178,91,163,60,179,148,235,199]) // start_session_gunner discriminator
    }));
    tx.feePayer = wk;
    const { blockhash } = await connection.getLatestBlockhash("processed");
    tx.recentBlockhash = blockhash;
    const signed = await wallet.signTransaction(tx);
    const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true });
    console.log("[MoltGunner] Session TX submitted:", sig);
    return true;
  } catch (e) {
    console.error("[MoltGunner] Session error:", e);
    if (e.message?.includes("already in use")) return true;
    if (e.message?.includes("rejected")) return false;
    return true; // allow game to start even if session TX is questionable
  }
}

async function startGame() {
  // Require wallet connection before playing
  if (!wallet && CONFIG.mode === 'live') {
    showToast('⚠️ Connect your wallet first!');
    connectWallet();
    return;
  }
  // Start on-chain session BEFORE game starts — player approves while safe
  if (wallet && CONFIG.mode === 'live') {
    setStatus('Starting on-chain session... approve in wallet');
    const ok = await startSessionGunnerOnChain();
    if (!ok) { setStatus('Session cancelled — press START to try again'); return; }
  }
  mouseDown = false; // prevent auto-fire from menu click
  const urlWave = new URLSearchParams(window.location.search).get('wave');
  game.state = 'playing'; game.wave = urlWave ? parseInt(urlWave) : 1; game.lives = CONFIG.playerLives;
  game.score = 0; game.kills = 0; game.killTarget = 40;
  game.cameraX = 0; game.spawnTimer = 0; game.enemiesSpawned = 0;
  game.allSpawned = false; game.invincibleTimer = 2.5; game.shieldTimer = 0; game.shieldHits = 0; game.miniBossSpawned = false; game.bossIntro = false; game._bossTriggered = false; game._bossWarning = false; game._bossWarningTimer = 0; game._elitesSpawned = 0;
  game.spawnInterval = CONFIG.spawnInterval;
  player.vx = 0; player.vy = 0;
  player.weapon = 'normal'; player.weaponTimer = 0; player.muzzleFlash = 0;
  player.hp = CONFIG.playerMaxHp;
  level = buildLevel(game.wave);
  // Position player on top of actual terrain at spawn point
  player.x = 16; // start near left edge but on first platform
  player.y = findGroundY(player.x + PW/2) - PH;
  bullets = []; enemies = []; particles = []; pickups = []; damageNumbers = []; trails = []; boss = null;
  // Pre-spawn enemies on different tiers
  const preG = Math.floor(GROUND_Y / T);
  const preTiers = [preG, preG, preG-3, preG, preG-3];
  for (let i = 0; i < 5; i++) {
    const ex = 300 + i * 200 + Math.random() * 80; // spread out, action starts soon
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
      hp: type==='heavy'?7: type==='soldier'?2:1,
      maxHp: type==='heavy'?7: type==='soldier'?2:1,
      shootTimer: 1+Math.random()*2,
      alive:true, flash:0, anim:Math.random()*10 });
    game.enemiesSpawned++;
  }
  // Spawn pickups on floating platforms
  if (level.floatingPickups) {
    for (const fp of level.floatingPickups) {
      const r = Math.random();
      const type = r<0.25?'spread': r<0.48?'rapid': r<0.66?'laser': r<0.84?'life':'shield';
      pickups.push({ x: fp.col*T + T/2, y: fp.row*T - 20, type, w:18, h:18, life:999 });
    }
  }
  const levelNames = ['', 'NEON JUNGLE', 'JUNGLE CANOPY', 'JUNGLE RIVER', 'ANCIENT TEMPLE', 'VOLCANIC RIFT'];
  const lvlName = levelNames[level.lvl] || `LEVEL ${level.lvl}`;
  game.waveAnnounce = { timer: 2.5, wave: game.wave, name: lvlName };
  hideOverlay(); setStatus(`Wave ${game.wave} — ${lvlName} — Eliminate all hostiles!`); updateHUD();
  setMusicLevel(level.lvl); setMusicIntensity('normal'); startMusic();
}
function resetGame() { game.totalAgiBurned = 0; game.totalX1xMinted = 0; startGame(); }

function playerHit(dmg = 1) {
  if (game.invincibleTimer > 0) return;
  // Shield absorbs the hit
  if (game.shieldTimer > 0 && game.shieldHits > 0) {
    game.shieldHits--;
    sfxPickup(); screenShake(2, 0.15);
    spawnBurst(player.x + PW/2, player.y + PH/2, 10, ['#44ccff','#88eeff','#fff']);
    spawnDmgNum(player.x + PW/2, player.y - 10, '🛡️ BLOCKED', '#44ccff');
    game.invincibleTimer = 0.5;
    if (game.shieldHits <= 0) { game.shieldTimer = 0; spawnDmgNum(player.x + PW/2, player.y - 25, 'SHIELD BREAK', '#ff8844'); }
    updateHUD();
    return;
  }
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
    game.state = 'continue';
    game.continueTimer = 10; // 10 second countdown
    game.continueChoice = null;
    stopMusic();
    // Save high score
    const walletKey = wallet?.publicKey?.toString() || 'guest';
    const hsKey = 'moltgunner_hs_' + walletKey;
    const prevHigh = parseInt(localStorage.getItem(hsKey) || '0');
    const isNewHigh = game.score > prevHigh;
    if (isNewHigh) localStorage.setItem(hsKey, game.score.toString());
    // Also save global leaderboard entry
    try {
      const lb = JSON.parse(localStorage.getItem('moltgunner_leaderboard') || '[]');
      lb.push({ wallet: walletKey.slice(0,8), score: game.score, wave: game.wave, date: Date.now() });
      lb.sort((a,b) => b.score - a.score);
      localStorage.setItem('moltgunner_leaderboard', JSON.stringify(lb.slice(0, 10))); // top 10
    } catch(e) {}
    // Show continue overlay with button
    showOverlay('CONTINUE?', `Score: ${game.score.toLocaleString()} · Wave ${game.wave} · Kills: ${game.kills}`, 'continue');
    const contBtn = document.getElementById('btn-continue');
    if (contBtn) {
      contBtn.textContent = '🔥 Buy & Burn AGI (0.05 XNT)';
      contBtn.classList.remove('hidden');
      contBtn.disabled = false;
    }
    if (ui.startBtn) {
      ui.startBtn.textContent = '💀 Give Up';
      ui.startBtn.classList.remove('hidden');
    }
  } else { game.state = 'dead'; game.deathTimer = 1.2; }
  updateHUD();
}
async function continueGame() {
  // Continue = spend 0.05 XNT → swap to AGI via XDEX → burn AGI on-chain
  const costXnt = 0.05;
  
  if (wallet?.publicKey && CONFIG.mode === 'live') {
    try {
      setStatus(`🔥 Burning ${costXnt} XNT → AGI...`);
      
      const wk = wallet.publicKey instanceof PublicKey ? wallet.publicKey : new PublicKey(wallet.publicKey.toString());
      const lamports = Math.round(costXnt * 1e9);
      
      // XDEX swap addresses (from MoltRunner — proven working)
      const XDEX_PROGRAM = new PublicKey('sEsYH97wqmfnkzHedjNcw3zyJdPvUmsa9AixhS4b4fN');
      const XDEX_POOL = new PublicKey('4sn8oCQWPikDxBkyRdd1S6bJ24oYjGF16aR7ZqCSXy4v');
      const XDEX_AMM = new PublicKey('2eFPWosizV6nSAGeSvi5tRgXLoqhjnSesra23ALA248c');
      const XDEX_XNT_VAULT = new PublicKey('FSxoLLMasBzDnqPDU7VzKXDmfp34cKJxXQsoXQEvwECf');
      const XDEX_AGI_VAULT = new PublicKey('ELG1JmpJETYxZCwFBesCrpJDukfrMmND3gKtVnsKtMgi');
      const XDEX_OBS = new PublicKey('CHobHjvibk3Tja3MfWEkVdzbJg8pDxFqh8qJ7WSUUXM4');
      const WXNT_MINT = new PublicKey('So11111111111111111111111111111111111111112');
      const AGI_MINT = new PublicKey(CONFIG.agiMint);
      const TOKEN_PROG = TOKEN_PROGRAM_ID;
      const ASSOC_TOKEN = ASSOCIATED_TOKEN_PROGRAM_ID;
      const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
      
      function getATA(owner, mint) {
        return PublicKey.findProgramAddressSync([owner.toBuffer(), TOKEN_PROG.toBuffer(), mint.toBuffer()], ASSOC_TOKEN)[0];
      }
      function getXdexAuth() {
        return PublicKey.findProgramAddressSync([new TextEncoder().encode('vault_and_lp_mint_auth_seed')], XDEX_PROGRAM)[0];
      }
      
      const wxntATA = getATA(wk, WXNT_MINT);
      const agiATA = getATA(wk, AGI_MINT);
      const authority = getXdexAuth();
      
      // Get swap quote from pool reserves
      const [xntBal, agiBal] = await Promise.all([
        connection.getTokenAccountBalance(XDEX_XNT_VAULT),
        connection.getTokenAccountBalance(XDEX_AGI_VAULT)
      ]);
      const reserveIn = BigInt(xntBal.value.amount);
      const reserveOut = BigInt(agiBal.value.amount);
      const amtIn = BigInt(lamports);
      const amtInFee = amtIn * 9975n / 10000n;
      const expectedAgi = Number(reserveOut * amtInFee / (reserveIn + amtInFee));
      const minOut = Math.floor(expectedAgi * 0.95); // 5% slippage
      
      setStatus(`Swapping ${costXnt} XNT → AGI & burning... approve in wallet`);
      
      const tx = new Transaction();
      
      // Memo
      tx.add(new TransactionInstruction({
        programId: MEMO_PROGRAM,
        keys: [{ pubkey: wk, isSigner: true, isWritable: false }],
        data: new TextEncoder().encode(`MoltGunner Continue\nWave ${game.wave}\nBuy & burn ${costXnt} XNT of AGI`)
      }));
      
      // Create ATAs if needed
      const [wxntInfo, agiInfo] = await Promise.all([
        connection.getAccountInfo(wxntATA),
        connection.getAccountInfo(agiATA)
      ]);
      if (!wxntInfo) {
        tx.add(new TransactionInstruction({
          programId: ASSOC_TOKEN,
          keys: [
            { pubkey: wk, isSigner: true, isWritable: true },
            { pubkey: wxntATA, isSigner: false, isWritable: true },
            { pubkey: wk, isSigner: false, isWritable: false },
            { pubkey: WXNT_MINT, isSigner: false, isWritable: false },
            { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
            { pubkey: TOKEN_PROG, isSigner: false, isWritable: false },
          ],
          data: new Uint8Array(0),
        }));
      }
      if (!agiInfo) {
        tx.add(new TransactionInstruction({
          programId: ASSOC_TOKEN,
          keys: [
            { pubkey: wk, isSigner: true, isWritable: true },
            { pubkey: agiATA, isSigner: false, isWritable: true },
            { pubkey: wk, isSigner: false, isWritable: false },
            { pubkey: AGI_MINT, isSigner: false, isWritable: false },
            { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
            { pubkey: TOKEN_PROG, isSigner: false, isWritable: false },
          ],
          data: new Uint8Array(0),
        }));
      }
      
      // Wrap XNT → WXNT
      tx.add(SystemProgram.transfer({ fromPubkey: wk, toPubkey: wxntATA, lamports }));
      tx.add(new TransactionInstruction({
        programId: TOKEN_PROG,
        keys: [{ pubkey: wxntATA, isSigner: false, isWritable: true }],
        data: new Uint8Array([17]), // syncNative
      }));
      
      // Swap WXNT → AGI via XDEX
      const swapData = new Uint8Array(24);
      [143,190,90,218,196,30,51,222].forEach((b,i) => swapData[i] = b); // swap discriminator
      new DataView(swapData.buffer).setBigUint64(8, BigInt(lamports), true);
      new DataView(swapData.buffer).setBigUint64(16, BigInt(minOut), true);
      tx.add(new TransactionInstruction({
        programId: XDEX_PROGRAM,
        keys: [
          { pubkey: wk, isSigner: true, isWritable: false },
          { pubkey: authority, isSigner: false, isWritable: false },
          { pubkey: XDEX_AMM, isSigner: false, isWritable: false },
          { pubkey: XDEX_POOL, isSigner: false, isWritable: true },
          { pubkey: wxntATA, isSigner: false, isWritable: true },
          { pubkey: agiATA, isSigner: false, isWritable: true },
          { pubkey: XDEX_XNT_VAULT, isSigner: false, isWritable: true },
          { pubkey: XDEX_AGI_VAULT, isSigner: false, isWritable: true },
          { pubkey: TOKEN_PROG, isSigner: false, isWritable: false },
          { pubkey: TOKEN_PROG, isSigner: false, isWritable: false },
          { pubkey: WXNT_MINT, isSigner: false, isWritable: false },
          { pubkey: AGI_MINT, isSigner: false, isWritable: false },
          { pubkey: XDEX_OBS, isSigner: false, isWritable: true },
        ],
        data: swapData,
      }));
      
      // Burn the received AGI
      const burnData = new Uint8Array(9);
      burnData[0] = 8; // SPL burn instruction
      new DataView(burnData.buffer).setBigUint64(1, BigInt(minOut), true);
      tx.add(new TransactionInstruction({
        programId: TOKEN_PROG,
        keys: [
          { pubkey: agiATA, isSigner: false, isWritable: true },
          { pubkey: AGI_MINT, isSigner: false, isWritable: true },
          { pubkey: wk, isSigner: true, isWritable: false },
        ],
        data: burnData,
      }));
      
      tx.feePayer = wk;
      const { blockhash } = await connection.getLatestBlockhash();
      tx.recentBlockhash = blockhash;
      
      const signed = await wallet.signTransaction(tx);
      const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true, maxRetries: 3 });
      setStatus(`Confirming: ${sig.slice(0,8)}...`);
      await connection.confirmTransaction(sig, 'confirmed');
      
      showToast(`🔥 ${costXnt} XNT → AGI burned! Continuing!`);
      
    } catch(e) {
      console.error('Continue burn failed:', e);
      const msg = e.message || '';
      if (msg.includes('rejected') || msg.includes('cancelled')) {
        showToast('Continue cancelled — no XNT burned.');
      } else {
        showToast('Continue failed: ' + msg.slice(0, 80));
      }
      return; // Don't continue if burn failed
    }
  } else {
    showToast(`Mock: Burned 0.05 XNT → AGI to continue`);
  }
  
  // Continue from current wave with fresh lives
  game.lives = CONFIG.playerLives;
  player.hp = CONFIG.playerMaxHp;
  game.state = 'playing';
  player.x = game.cameraX + 60;
  const groundAt = findGroundY(player.x + PW/2);
  player.y = groundAt - PH - 4;
  player.vx = 0; player.vy = 0; player.onGround = false;
  game.invincibleTimer = 3;
  if (!_musicMuted) startMusic();
  updateHUD();
  hideOverlay();
}
function declineContinue() {
  game.state = 'gameOver';
  const walletKey = wallet?.publicKey?.toString() || 'guest';
  const hsKey = 'moltgunner_hs_' + walletKey;
  const prevHigh = parseInt(localStorage.getItem(hsKey) || '0');
  const isNewHigh = game.score > prevHigh;
  const highText = isNewHigh ? `\n🏆 NEW HIGH SCORE!` : `\nHigh Score: ${prevHigh.toLocaleString()}`;
  showOverlay('GAME OVER', `Score: ${game.score.toLocaleString()} · Kills: ${game.kills}${highText}\n\nPress ENTER to restart`, 'start');
  if (ui.startBtn) ui.startBtn.textContent = '🔄 RESTART';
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
  game.totalAgiBurned += agi; game.totalX1xMinted += x1x;
  game.state = 'waveComplete'; // separate state so Enter doesn't re-trigger claim

  // Show success screen with TX link and Next Wave button
  const lastSig = game._lastClaimSig || '';
  const txLink = lastSig ? `https://x1bench.vercel.app/#${lastSig}` : '';
  const nextWave = game.wave + 1;
  const nextAgi = CONFIG.waveAgiBurn(nextWave), nextX1x = CONFIG.waveX1xMint(nextWave);
  
  let successMsg = `✅ Burned ${agi} AGI → Minted ${x1x} X1X!\n\nScore: ${game.score.toLocaleString()}`;
  if (txLink) successMsg += `\n\n🔗 View on X1 Bench`;
  successMsg += `\n\nNext: Wave ${nextWave} — Burn ${nextAgi} AGI → Mint ${nextX1x} X1X`;
  
  showOverlay(`WAVE ${game.wave} COMPLETE!`, successMsg, 'next');
  
  // Add TX link if we have a signature
  if (txLink) {
    setTimeout(() => {
      const sub = document.getElementById('overlay-subtitle');
      if (sub) {
        sub.innerHTML = sub.innerHTML.replace('🔗 View on X1 Bench',
          `<a href="${txLink}" target="_blank" rel="noopener" style="color:#44ff88;text-decoration:underline;cursor:pointer">🔗 View on X1 Bench</a>`);
      }
    }, 50);
  }
  
  // Show Next Wave button — click handled by event listener (checks game.state === 'waveComplete')
  if (ui.claimBtn) {
    ui.claimBtn.textContent = `⚔️ Start Wave ${nextWave}`;
    ui.claimBtn.disabled = false;
  }
}

function advanceToNextWave() {
  game.wave++;
  game.spawnInterval = Math.max(0.4, CONFIG.spawnInterval - game.wave * 0.1);
  game.killTarget = 40 + game.wave * 5; game.kills = 0;
  game.miniBossSpawned = false; game._bossTriggered = false; game._bossWarning = false; game._elitesSpawned = 0;
  game.miniBossKillThreshold = Math.floor(game.killTarget * 0.6);
  game.enemiesSpawned = 0; game.allSpawned = false; game.spawnTimer = 1.5;
  game.cameraX = 0;
  player.vx = 0; player.vy = 0; game.invincibleTimer = 2.0;
  level = buildLevel(game.wave);
  player.x = 16;
  player.y = findGroundY(player.x + PW/2) - PH;
  bullets = []; enemies = []; pickups = []; damageNumbers = []; trails = []; boss = null;
  const levelNames2 = ['', 'NEON JUNGLE', 'JUNGLE CANOPY', 'JUNGLE RIVER', 'ANCIENT TEMPLE', 'VOLCANIC RIFT'];
  const lvlName2 = levelNames2[level.lvl] || `LEVEL ${level.lvl}`;
  game.waveAnnounce = { timer: 2.5, wave: game.wave, name: lvlName2 };
  hideOverlay(); setStatus(`Wave ${game.wave} — ${lvlName2} — ${CONFIG.waveAgiBurn(game.wave)} AGI → ${CONFIG.waveX1xMint(game.wave)} X1X`);
  setMusicLevel(level.lvl); setMusicIntensity('normal'); startMusic();
  // Session persists between waves — claim_wave_gunner resets start_slot automatically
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
//  BOSS: JUNGLE BORER (Level 1) / CANOPY GUARDIAN (Level 2)
//  Template: one hitbox (head), 3 phases, 6 attacks
// ═══════════════════════════════════════════════

function spawnBoss() {
  const bossAreaX = level.bossX || (level.width - W * 0.8);

  if (level.lvl === 5) {
    // ═══ MAGMA WYRM — dragon-like creature wreathed in fire ═══
    boss = {
      bossType: 'wyrm',
      x: bossAreaX + W * 0.35,
      y: GROUND_Y - 180,    // hovers low, close to ground but airborne
      w: 150, h: 130,
      hp: 360 + game.wave * 45,
      maxHp: 360 + game.wave * 45,
      phase: 1,
      defeated: false,
      anim: 0,
      flashTimer: 0,
      attackTimer: 2.5,
      attackIdx: 0,
      baseX: bossAreaX + W * 0.35,
      baseY: GROUND_Y - 180,
      bobOffset: 0,
      swoopX: 0, swoopY: 0,
      wingAngle: 0,
      mouthOpen: 0,
      eyeGlow: 0,
      segmentWave: 0,
      holeX: bossAreaX + W * 0.35 + 40,
      lungeX: 0,
      introState: 'scroll',
      introTimer: 0,
      emergeProgress: 0,
    };
  } else if (level.lvl === 4) {
    // ═══ TEMPLE GOLEM — massive stone construct ═══
    boss = {
      bossType: 'golem',
      x: bossAreaX + W * 0.3,
      y: GROUND_Y - 140,
      w: 180, h: 150,
      hp: 320 + game.wave * 40,
      maxHp: 320 + game.wave * 40,
      phase: 1,
      defeated: false,
      anim: 0,
      flashTimer: 0,
      attackTimer: 2.5,
      attackIdx: 0,
      baseX: bossAreaX + W * 0.3,
      baseY: GROUND_Y - 140,
      bobOffset: 0,
      lungeX: 0,
      mouthOpen: 0,
      eyeGlow: 0,
      segmentWave: 0,
      holeX: bossAreaX + W * 0.3 + 40,
      introState: 'scroll',
      introTimer: 0,
      emergeProgress: 0,
    };
  } else if (level.lvl === 2) {
    // ═══ CANOPY GUARDIAN — giant bird-beast perched in the treetops ═══
    boss = {
      bossType: 'canopy',
      x: bossAreaX + W * 0.35,
      y: GROUND_Y - 320,
      w: 150, h: 130,
      hp: 240 + game.wave * 30,
      maxHp: 240 + game.wave * 30,
      phase: 1,
      defeated: false,
      anim: 0,
      flashTimer: 0,
      attackTimer: 2.5,
      attackIdx: 0,
      baseX: bossAreaX + W * 0.35,
      baseY: GROUND_Y - 320,
      bobOffset: 0,
      swoopX: 0, swoopY: 0,  // for dive attack
      wingAngle: 0,
      mouthOpen: 0,
      eyeGlow: 0,
      featherWave: 0,
      // Intro sequence
      introState: 'scroll',
      introTimer: 0,
      emergeProgress: 0,
      holeX: bossAreaX + W * 0.35 + 40,  // needed for compatibility
      lungeX: 0, segmentWave: 0,         // compat fields
    };
  } else if (level.lvl === 3) {
    // ═══ RIVER SERPENT — ancient snake from the deep river ═══
    boss = {
      bossType: 'serpent',
      x: bossAreaX + W * 0.35,
      y: GROUND_Y - 160,   // grounded — coiled on the riverbank
      w: 140, h: 120,
      hp: 280 + game.wave * 35,
      maxHp: 280 + game.wave * 35,
      phase: 1,
      defeated: false,
      anim: 0,
      flashTimer: 0,
      attackTimer: 2.5,
      attackIdx: 0,
      baseX: bossAreaX + W * 0.35,
      baseY: GROUND_Y - 160,  // grounded
      bobOffset: 0,
      slitherX: 0, slitherY: 0,
      coilAngle: 0,
      mouthOpen: 0,
      eyeGlow: 0,
      segmentWave: 0,
      holeX: bossAreaX + W * 0.35 + 40,
      lungeX: 0,
      introState: 'scroll',
      introTimer: 0,
      emergeProgress: 0,
    };
  } else {
    // ═══ JUNGLE BORER — giant worm from underground ═══
    boss = {
      bossType: 'borer',
      x: bossAreaX + W * 0.3,
      y: GROUND_Y - 250,
      w: 140, h: 140,
      hp: 200 + game.wave * 25,
      maxHp: 200 + game.wave * 25,
      phase: 1,
      defeated: false,
      anim: 0,
      flashTimer: 0,
      attackTimer: 3.0,
      attackIdx: 0,
      baseX: bossAreaX + W * 0.3,
      baseY: GROUND_Y - 250,
      holeX: bossAreaX + W * 0.3 + 40,
      bobOffset: 0,
      lungeX: 0,
      burrowed: false,
      burrowTimer: 0,
      mouthOpen: 0,
      eyeGlow: 0,
      segmentWave: 0,
      introState: 'scroll',
      introTimer: 0,
      emergeProgress: 0,
    };
  }

  game.bossIntro = true;
  // Teleport player to boss area
  const maxCam = Math.max(0, bossAreaX - W * 0.1);
  player.x = maxCam + 80;
  // Find actual ground at spawn point — never spawn over a hole
  const spawnGround = findGroundY(player.x + PW/2);
  player.y = spawnGround - PH - 4;
  player.vx = 0; player.vy = 0;
  setStatus('');
  playSFX('bossWarn');
  setMusicIntensity('boss');
  startMusic(); // ensure music restarts for boss fight on all levels
  // Pre-fight pickups — generous before boss
  pickups.push({ x: player.x + 40, y: GROUND_Y - 30, type: 'life', w:18, h:18, life:30 });
  pickups.push({ x: player.x + 70, y: GROUND_Y - 30, type: 'life', w:18, h:18, life:30 });
  pickups.push({ x: player.x + 100, y: GROUND_Y - 30, type: 'spread', w:18, h:18, life:30 });
  pickups.push({ x: player.x + 130, y: GROUND_Y - 30, type: 'rapid', w:18, h:18, life:30 });
  pickups.push({ x: player.x + 160, y: GROUND_Y - 30, type: 'laser', w:18, h:18, life:30 });
  pickups.push({ x: player.x + 190, y: GROUND_Y - 30, type: 'shield', w:18, h:18, life:30 });
}

function updateBoss(dt) {
  if (!boss || boss.defeated) return;
  const b = boss;
  b.anim += dt;
  b.segmentWave += dt * 3;
  if (b.flashTimer > 0) b.flashTimer -= dt;
  b.eyeGlow = 0.5 + 0.5 * Math.sin(b.anim * 4);

  // ── INTRO SEQUENCE ──
  if (b.introState !== 'fight') {
    b.introTimer += dt;
    if (b.introState === 'scroll') {
      // Scroll camera to boss area
      const targetCam = Math.max(0, b.baseX - W * 0.4);
      game.cameraX += (targetCam - game.cameraX) * 2.5 * dt;
      if (b.introTimer > 1.5) { b.introState = 'rumble'; b.introTimer = 0; }
    } else if (b.introState === 'rumble') {
      // Ground shakes
      game.shakeTimer = 0.1;
      game.shakeIntensity = Math.min(b.introTimer * 5, 8);
      if (b.introTimer > 1.2) {
        b.introState = 'emerge'; b.introTimer = 0;
        screenShake(12, 1.0); sfxExplosion();
      }
    } else if (b.introState === 'emerge') {
      // Boss rises from the ground
      b.emergeProgress = Math.min(b.introTimer / 2.0, 1);
      if (b.introTimer < 1.5) { game.shakeTimer = 0.1; game.shakeIntensity = 4 * (1 - b.emergeProgress); }
      // Red flash on first emergence
      if (b.introTimer < 0.3) { b._redFlash = 1 - b.introTimer / 0.3; }
      else { b._redFlash = 0; }
      if (b.emergeProgress >= 1) { b.introState = 'title'; b.introTimer = 0; b._redFlash = 0.8; screenShake(6, 0.4); playSFX('bossWarn'); }
    } else if (b.introState === 'title') {
      // Show boss title card
      b.mouthOpen = Math.min(1, b.introTimer * 2);
      if (b.introTimer > 2.0) {
        b.introState = 'fight'; b.mouthOpen = 0; game.bossIntro = false;
        setStatus('⚠️ FIGHT! ⚠️');
      }
    }
    return; // don't run combat during intro
  }

  // Phase transitions
  const hpPct = b.hp / b.maxHp;
  if (b.bossType === 'golem') {
    if (hpPct <= 0.5 && b.phase === 1) {
      b.phase = 2;
      screenShake(8, 0.6); sfxExplosion();
      spawnBurst(b.x + b.w/2, b.y + b.h/2, 25, ['#aa8844','#ddbb66','#886633']);
      setStatus('⚠️ GOLEM ENRAGED! ⚠️');
    }
    if (hpPct <= 0.2 && b.phase === 2) {
      b.phase = 3;
      screenShake(12, 1.0); sfxExplosion();
      spawnBurst(b.x + b.w/2, b.y + b.h/2, 35, ['#ff4400','#ffaa00','#886633']);
      setStatus('💀 GOLEM DESPERATE! 💀');
    }

    // Movement — stomp toward player when not attacking, heavy and grounded
    const golemSpeed = b.phase === 3 ? 30 : 20;
    const golemDir = player.x < b.baseX ? -1 : 1;
    if (b.attackTimer > 0.3) {
      // Stomp toward player between attacks
      b.baseX += golemDir * golemSpeed * dt;
    }
    // Stomp bob — heavier vertical motion to sell the weight
    const stompFreq = b.phase === 3 ? 4.0 : 2.5;
    const stompAmp = b.phase === 3 ? 12 : 8;
    b.bobOffset = Math.abs(Math.sin(b.anim * stompFreq)) * -stompAmp;
    b.x = b.baseX + b.lungeX + Math.sin(b.anim * 0.5) * 10;
    b.y = b.baseY + b.bobOffset;

    // Lunge recovery
    if (b.lungeX < 0) b.lungeX = Math.min(0, b.lungeX + 100 * dt);
    if (b.lungeX > 0) b.lungeX = Math.max(0, b.lungeX - 100 * dt);
  } else if (b.bossType === 'wyrm') {
    if (hpPct <= 0.5 && b.phase === 1) {
      b.phase = 2;
      screenShake(8, 0.6); sfxExplosion();
      spawnBurst(b.x + b.w/2, b.y + b.h/2, 25, ['#ff4400','#ff8800','#ffcc00']);
      setStatus('⚠️ WYRM ENRAGED! ⚠️');
    }
    if (hpPct <= 0.2 && b.phase === 2) {
      b.phase = 3;
      screenShake(12, 1.0); sfxExplosion();
      spawnBurst(b.x + b.w/2, b.y + b.h/2, 35, ['#ff0000','#ff4400','#ffff44']);
      setStatus('💀 WYRM DESPERATE! 💀');
    }

    // Movement — circle player position, swoop low then rise
    b.wingAngle = (b.wingAngle || 0) + dt * (b.phase === 3 ? 9 : 6);
    // Circle around the player's X position
    const wyrmCircleR = b.phase === 3 ? 100 : 70;
    const wyrmOrbitSpeed = b.phase === 3 ? 0.9 : 0.6;
    const targetX = player.x + Math.sin(b.anim * wyrmOrbitSpeed) * wyrmCircleR;
    b.baseX += (targetX - b.baseX) * 1.5 * dt;
    // Swoop low then rise — sinusoidal altitude change
    const swoopPhase = Math.sin(b.anim * (b.phase === 3 ? 1.0 : 0.6));
    const swoopDepth = b.phase === 3 ? 60 : 40;
    b.bobOffset = swoopPhase * swoopDepth;
    b.x = b.baseX + b.swoopX;
    b.y = b.baseY + b.swoopY + b.bobOffset;

    // Swoop recovery
    if (b.swoopX !== 0) b.swoopX *= (1 - 2 * dt);
    if (b.swoopY !== 0) b.swoopY *= (1 - 2 * dt);
    if (Math.abs(b.swoopX) < 1) b.swoopX = 0;
    if (Math.abs(b.swoopY) < 1) b.swoopY = 0;
  } else if (b.bossType === 'canopy') {
    if (hpPct <= 0.5 && b.phase === 1) {
      b.phase = 2;
      screenShake(6, 0.5); sfxExplosion();
      spawnBurst(b.x + b.w/2, b.y + b.h/2, 25, ['#44ff88','#88ffcc','#ffaa00']);
      setStatus('⚠️ GUARDIAN ENRAGED! ⚠️');
    }
    if (hpPct <= 0.2 && b.phase === 2) {
      b.phase = 3;
      screenShake(10, 0.8); sfxExplosion();
      spawnBurst(b.x + b.w/2, b.y + b.h/2, 35, ['#ff0044','#ff4400','#44ffaa']);
      setStatus('💀 GUARDIAN DESPERATE! 💀');
    }

    // Movement — wider circular flight path, occasional dive
    b.wingAngle += dt * (b.phase === 3 ? 8 : 5);
    b.featherWave += dt * 3;
    const canopyCircleR = b.phase === 3 ? 100 : 70;
    const canopyOrbitSpd = b.phase === 3 ? 0.9 : 0.6;
    b.x = b.baseX + b.swoopX + Math.sin(b.anim * canopyOrbitSpd) * canopyCircleR;
    // Dive pattern — occasionally swoops low then rises
    const divePhase = Math.sin(b.anim * (b.phase === 3 ? 0.8 : 0.5));
    const diveDepth = b.phase === 3 ? 70 : 45;
    b.bobOffset = divePhase > 0.5 ? divePhase * diveDepth : Math.sin(b.anim * 1.5) * 20;
    b.y = b.baseY + b.swoopY + b.bobOffset;

    // Swoop recovery
    if (b.swoopX !== 0) b.swoopX *= (1 - 2 * dt);
    if (b.swoopY !== 0) b.swoopY *= (1 - 2 * dt);
    if (Math.abs(b.swoopX) < 1) b.swoopX = 0;
    if (Math.abs(b.swoopY) < 1) b.swoopY = 0;
  } else if (b.bossType === 'serpent') {
    if (hpPct <= 0.5 && b.phase === 1) {
      b.phase = 2;
      screenShake(6, 0.5); sfxExplosion();
      spawnBurst(b.x + b.w/2, b.y + b.h/2, 25, ['#4488ff','#44ddff','#aa44ff']);
      setStatus('⚠️ SERPENT ENRAGED! ⚠️');
    }
    if (hpPct <= 0.2 && b.phase === 2) {
      b.phase = 3;
      screenShake(10, 0.8); sfxExplosion();
      spawnBurst(b.x + b.w/2, b.y + b.h/2, 35, ['#ff0044','#8844ff','#44ffdd']);
      setStatus('💀 SERPENT DESPERATE! 💀');
    }

    // Movement — aggressive slithering, coil/uncoil
    b.coilAngle += dt * (b.phase === 3 ? 4 : 2.5);
    // Side-to-side slithering — wider and faster
    const slitherSpeed = b.phase === 3 ? 1.2 : 0.8;
    const slitherRange = b.phase === 3 ? 80 : 55;
    const sway = Math.sin(b.anim * slitherSpeed) * slitherRange;
    // Coil/uncoil — vertical compression and release
    const coilPhase = Math.sin(b.anim * (b.phase === 3 ? 2.0 : 1.2));
    b.bobOffset = coilPhase * (b.phase === 3 ? 35 : 22);
    b.x = b.baseX + b.slitherX + sway;
    b.y = b.baseY + b.slitherY + b.bobOffset;

    // Slither recovery
    if (b.slitherX !== 0) b.slitherX *= (1 - 2 * dt);
    if (b.slitherY !== 0) b.slitherY *= (1 - 2 * dt);
    if (Math.abs(b.slitherX) < 1) b.slitherX = 0;
    if (Math.abs(b.slitherY) < 1) b.slitherY = 0;
  } else {
    if (hpPct <= 0.5 && b.phase === 1) {
      b.phase = 2;
      screenShake(6, 0.5); sfxExplosion();
      spawnBurst(b.x + b.w/2, b.y + b.h/2, 25, ['#ff4400','#ffaa00','#8B6914']);
      setStatus('⚠️ BORER ENRAGED! ⚠️');
    }
    if (hpPct <= 0.2 && b.phase === 2) {
      b.phase = 3;
      screenShake(10, 0.8); sfxExplosion();
      spawnBurst(b.x + b.w/2, b.y + b.h/2, 35, ['#ff0044','#ff4400','#ffff44']);
      setStatus('💀 BORER DESPERATE! 💀');
    }

    // Movement — aggressive bobbing, occasional lunge toward player
    const borerBobFreq = b.phase === 3 ? 3.5 : 2.2;
    const borerBobAmp = b.phase === 3 ? 35 : 22;
    b.bobOffset = Math.sin(b.anim * borerBobFreq) * borerBobAmp;
    // Periodic lunge toward player between attacks
    if (b.lungeX === 0 && b.attackTimer > 0.5 && Math.sin(b.anim * 1.3) > 0.9) {
      const lungeDir = player.x < b.baseX ? -1 : 1;
      b.lungeX = lungeDir * (b.phase === 3 ? -80 : -50);
    }
    const borerSway = Math.sin(b.anim * (b.phase === 3 ? 1.2 : 0.8)) * (b.phase === 3 ? 35 : 20);
    b.x = b.baseX + b.lungeX + borerSway;
    b.y = b.baseY + b.bobOffset;

    // Lunge recovery
    if (b.lungeX < 0) b.lungeX = Math.min(0, b.lungeX + 120 * dt);
    if (b.lungeX > 0) b.lungeX = Math.max(0, b.lungeX - 120 * dt);
  }

  // Mouth animation
  if (b.mouthOpen > 0) b.mouthOpen = Math.max(0, b.mouthOpen - dt * 2);

  // Attacks — faster cadence per phase
  b.attackTimer -= dt;
  if (b.attackTimer <= 0) {
    bossAttack(b);
    // Cap attack timer to phase-based max: p1=2.0s, p2=1.5s, p3=1.0s
    const maxTimer = b.phase === 3 ? 1.0 : b.phase === 2 ? 1.5 : 2.0;
    if (b.attackTimer > maxTimer) b.attackTimer = maxTimer;
  }

  // Body collision
  if (game.invincibleTimer <= 0 && boxHit(player.x, player.y, PW, PH, b.x, b.y, b.w, b.h)) {
    playerHit(2);
  }
}

function bossAttack(b) {
  const cx = b.x + b.w/2, cy = b.y + b.h/2;
  const p = b.phase;

  if (b.bossType === 'golem') {
    // ═══ TEMPLE GOLEM ATTACKS ═══
    const gpatterns = p === 1 ? 4 : p === 2 ? 5 : 6;
    b.attackIdx = (b.attackIdx + 1) % gpatterns;

    switch (b.attackIdx) {
      case 0: { // Boulder throw — arced projectiles
        b.mouthOpen = 1;
        const count = p === 3 ? 6 : p === 2 ? 4 : 3;
        for (let i = 0; i < count; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            const dx = player.x - cx;
            const spd = p === 3 ? 240 : 180;
            bullets.push({ x:cx, y:cy-20, vx:dx*0.3 + (Math.random()-0.5)*60, vy:-200 - Math.random()*80, w:10, h:10, enemy:true, life:4, type:'boss' });
            playSFX('shoot', 0.3);
          }, i * 200);
        }
        b.attackTimer = p === 3 ? 1.0 : 1.4;
        break;
      }
      case 1: { // Ground pound — shockwave along ground
        b.lungeX = 0;
        b.mouthOpen = 1;
        screenShake(10, 0.6);
        sfxExplosion();
        spawnBurst(cx - 30, GROUND_Y, 15, ['#886633','#aa8844','#ddbb66']);
        for (let i = 0; i < 10; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            bullets.push({ x: cx - 50 - i*50, y: GROUND_Y-12, vx: -200, vy: 0, w:14, h:14, enemy:true, life:2.5, type:'shockwave' });
            bullets.push({ x: cx + 50 + i*50, y: GROUND_Y-12, vx: 200, vy: 0, w:14, h:14, enemy:true, life:2.5, type:'shockwave' });
          }, i * 70);
        }
        b.attackTimer = p === 3 ? 1.0 : 1.5;
        break;
      }
      case 2: { // Pillar slam — falling stone columns
        b.mouthOpen = 0.5;
        const pillarCount = p === 3 ? 7 : p === 2 ? 5 : 3;
        for (let i = 0; i < pillarCount; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            const px = player.x + (i - pillarCount/2) * 70 + (Math.random()-0.5)*30;
            bullets.push({ x:px, y:-20, vx:0, vy:300, w:12, h:16, enemy:true, life:3, type:'boss' });
            playSFX('shoot', 0.2);
          }, i * 180);
        }
        b.attackTimer = p === 3 ? 1.2 : 1.6;
        break;
      }
      case 3: { // Summon minions
        b.mouthOpen = 0.5;
        const minionCount = p >= 2 ? 3 : 2;
        for (let i = 0; i < minionCount; i++) {
          enemies.push({ x:b.baseX + (i-1)*50, y:GROUND_Y-28, w:26, h:28, vx:-60-Math.random()*30, vy:0, type:'soldier', hp:2, maxHp:2, shootTimer:1, alive:true, flash:0, anim:0 });
        }
        if (p >= 2) {
          enemies.push({ x:b.baseX-40, y:GROUND_Y-22, w:22, h:22, vx:-80, vy:0, type:'runner', hp:1, maxHp:1, shootTimer:1.5, alive:true, flash:0, anim:0 });
        }
        playSFX('explode', 0.5);
        b.attackTimer = p === 3 ? 0.9 : 1.4;
        break;
      }
      case 4: { // Stone rain (phase 2+) — random falling stones
        b.mouthOpen = 1;
        screenShake(6, 0.4);
        const stoneCount = p === 3 ? 12 : 8;
        for (let i = 0; i < stoneCount; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            const rx = game.cameraX + Math.random() * W;
            bullets.push({ x:rx, y:-10 - Math.random()*40, vx:(Math.random()-0.5)*40, vy:220 + Math.random()*80, w:10, h:10, enemy:true, life:3, type:'boss' });
          }, i * 100);
        }
        b.attackTimer = p === 3 ? 1.0 : 1.5;
        break;
      }
      case 5: { // Earthquake (phase 3) — screen-wide shockwave
        b.mouthOpen = 1;
        screenShake(14, 1.0);
        sfxExplosion();
        // Multiple waves of ground shockwaves from both sides
        for (let wave = 0; wave < 3; wave++) {
          for (let i = 0; i < 6; i++) {
            setTimeout(() => {
              if (!boss || boss.defeated) return;
              const wx = game.cameraX + i * (W/6) + 20;
              bullets.push({ x:wx, y:GROUND_Y - 10 - wave*30, vx:(Math.random()-0.5)*60, vy:-80 - Math.random()*40, w:12, h:12, enemy:true, life:2.5, type:'shockwave' });
            }, wave * 200 + i * 50);
          }
        }
        b.attackTimer = 2.0;
        break;
      }
    }
    return;
  }

  if (b.bossType === 'wyrm') {
    // ═══ MAGMA WYRM ATTACKS ═══
    const wpatterns = p === 1 ? 4 : p === 2 ? 5 : 6;
    b.attackIdx = (b.attackIdx + 1) % wpatterns;

    switch (b.attackIdx) {
      case 0: { // Flame breath — wide cone of projectiles
        b.mouthOpen = 1;
        const count = p === 3 ? 12 : p === 2 ? 8 : 5;
        const spreadAngle = p === 3 ? 1.8 : 1.4;
        for (let i = 0; i < count; i++) {
          const angle = Math.PI + spreadAngle/2 - spreadAngle * i / (count-1);
          const spd = p === 3 ? 280 : 220;
          bullets.push({ x:cx-30, y:cy+20, vx:Math.cos(angle)*spd, vy:Math.sin(angle)*spd, w:7, h:7, enemy:true, life:3.5, type:'boss' });
        }
        playSFX('shoot', 0.4);
        b.attackTimer = p === 3 ? 1.0 : 1.4;
        break;
      }
      case 1: { // Lava pool — area denial drops
        b.mouthOpen = 0.5;
        const poolCount = p === 3 ? 5 : p === 2 ? 3 : 2;
        for (let i = 0; i < poolCount; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            const px = player.x + (i - poolCount/2) * 80 + (Math.random()-0.5)*40;
            // Arced shot that lands and stays
            bullets.push({ x:cx, y:cy, vx:(px-cx)*0.4, vy:-180, w:10, h:10, enemy:true, life:4, type:'boss' });
            playSFX('shoot', 0.2);
          }, i * 200);
        }
        b.attackTimer = p === 3 ? 1.0 : 1.3;
        break;
      }
      case 2: { // Magma mortar — arced explosions
        b.mouthOpen = 1;
        screenShake(6, 0.4);
        sfxExplosion();
        const mortarCount = p === 3 ? 8 : p === 2 ? 5 : 3;
        for (let i = 0; i < mortarCount; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            const mx = player.x + (Math.random()-0.5)*200;
            bullets.push({ x:mx, y:-20, vx:(Math.random()-0.5)*30, vy:260 + Math.random()*60, w:12, h:12, enemy:true, life:3, type:'boss' });
          }, i * 120);
        }
        b.attackTimer = p === 3 ? 1.0 : 1.4;
        break;
      }
      case 3: { // Wing gust — pushback + projectiles
        const dir = player.x < cx ? -1 : 1;
        b.swoopX = dir * (p === 3 ? -300 : -180);
        b.swoopY = p === 3 ? 180 : 120;
        b.mouthOpen = 1;
        screenShake(8, 0.5);
        sfxExplosion();
        for (let i = 0; i < 6; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            bullets.push({ x:boss.x+boss.w/2, y:boss.y+boss.h, vx:(Math.random()-0.5)*100, vy:200, w:8, h:8, enemy:true, life:2.5, type:'shockwave' });
          }, i * 80);
        }
        b.attackTimer = p === 3 ? 0.8 : 1.2;
        break;
      }
      case 4: { // Eruption (phase 2+) — geysers from below
        b.mouthOpen = 1;
        screenShake(8, 0.5);
        const geyserCount = p === 3 ? 8 : 5;
        for (let i = 0; i < geyserCount; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            const gx = game.cameraX + (i+0.5) * (W / geyserCount);
            for (let j = 0; j < 3; j++) {
              bullets.push({ x:gx + (Math.random()-0.5)*20, y:GROUND_Y, vx:(Math.random()-0.5)*30, vy:-250 - j*40, w:8, h:8, enemy:true, life:2.5, type:'boss' });
            }
            playSFX('shoot', 0.2);
          }, i * 120);
        }
        b.attackTimer = p === 3 ? 1.0 : 1.5;
        break;
      }
      case 5: { // Inferno (phase 3) — ring of fire closing in
        b.mouthOpen = 1;
        screenShake(10, 0.8);
        sfxExplosion();
        const ringCount = 16;
        for (let ring = 0; ring < 3; ring++) {
          const radius = 250 - ring * 60;
          for (let i = 0; i < ringCount; i++) {
            setTimeout(() => {
              if (!boss || boss.defeated) return;
              const angle = (Math.PI * 2 * i) / ringCount;
              const rx = player.x + PW/2 + Math.cos(angle) * radius;
              const ry = player.y + PH/2 + Math.sin(angle) * radius;
              const spd = 100 + ring * 20;
              bullets.push({ x:rx, y:ry, vx:-Math.cos(angle)*spd, vy:-Math.sin(angle)*spd, w:7, h:7, enemy:true, life:3, type:'boss' });
            }, ring * 300);
          }
        }
        b.attackTimer = 2.2;
        break;
      }
    }
    return;
  }

  if (b.bossType === 'canopy') {
    // ═══ CANOPY GUARDIAN ATTACKS ═══
    const patterns = p === 1 ? 4 : p === 2 ? 5 : 6;
    b.attackIdx = (b.attackIdx + 1) % patterns;

    switch (b.attackIdx) {
      case 0: { // Feather fan — spread of projectiles downward
        b.mouthOpen = 1;
        const count = p === 3 ? 10 : p === 2 ? 7 : 5;
        const spreadAngle = p === 3 ? 1.6 : 1.2;
        for (let i = 0; i < count; i++) {
          const angle = -Math.PI/2 - spreadAngle/2 + spreadAngle * i / (count-1);
          const spd = p === 3 ? 260 : 200;
          bullets.push({ x:cx, y:cy+30, vx:Math.cos(angle)*spd, vy:Math.sin(angle)*spd, w:7, h:7, enemy:true, life:3.5, type:'boss' });
        }
        playSFX('shoot', 0.4);
        b.attackTimer = p === 3 ? 1.2 : 1.5;
        break;
      }
      case 1: { // Diving swoop — boss dives toward player
        const dir = player.x < cx ? -1 : 1;
        b.swoopX = dir * (p === 3 ? -350 : -200);
        b.swoopY = p === 3 ? 200 : 150;
        b.mouthOpen = 1;
        screenShake(8, 0.5);
        sfxExplosion();
        // Wind gust projectiles along dive path
        for (let i = 0; i < 4; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            bullets.push({ x:boss.x+boss.w/2, y:boss.y+boss.h, vx:(Math.random()-0.5)*80, vy:180, w:10, h:10, enemy:true, life:2, type:'shockwave' });
          }, i * 100);
        }
        b.attackTimer = p === 3 ? 0.8 : 1.3;
        break;
      }
      case 2: { // Spore bombs — drop projectiles that explode on ground
        b.mouthOpen = 0.5;
        const bombs = p === 3 ? 6 : p === 2 ? 4 : 3;
        for (let i = 0; i < bombs; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            const bx = boss.x + (Math.random()-0.5) * 200;
            bullets.push({ x:bx, y:boss.y+boss.h, vx:(Math.random()-0.5)*40, vy:50, w:12, h:12, enemy:true, life:4, type:'boss' });
            playSFX('shoot', 0.2);
          }, i * 200);
        }
        b.attackTimer = p === 3 ? 1.0 : 1.4;
        break;
      }
      case 3: { // Summon flyers — canopy minions
        b.mouthOpen = 0.5;
        const flyCount = p >= 2 ? 3 : 2;
        for (let i = 0; i < flyCount; i++) {
          enemies.push({ x:b.x + (i-1)*60, y:b.y-20, w:28, h:24, vx:-40-Math.random()*40, vy:20, type:'flyer', hp:1, maxHp:1, shootTimer:1.5, alive:true, flash:0, anim:0 });
        }
        if (p >= 2) {
          enemies.push({ x:b.baseX-60, y:GROUND_Y-28, w:26, h:28, vx:-60, vy:0, type:'soldier', hp:2, maxHp:2, shootTimer:1, alive:true, flash:0, anim:0 });
        }
        playSFX('explode', 0.5);
        b.attackTimer = p === 3 ? 0.9 : 1.5;
        break;
      }
      case 4: { // Vine lash — horizontal sweeping wave (phase 2+)
        screenShake(6, 0.4);
        sfxExplosion();
        const lashY = player.y;  // targets player's current height
        for (let i = 0; i < 8; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            bullets.push({ x: boss.x - 40 - i*55, y: lashY, vx: -220, vy: (Math.random()-0.5)*40, w:14, h:8, enemy:true, life:2.5, type:'shockwave' });
          }, i * 70);
        }
        b.attackTimer = p === 3 ? 1.0 : 1.5;
        break;
      }
      case 5: { // Feather storm — rapid aimed barrage (phase 3)
        b.mouthOpen = 1;
        for (let i = 0; i < 10; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            const dx = player.x - cx + (Math.random()-0.5)*60;
            const dy = player.y - cy + (Math.random()-0.5)*40;
            const len = Math.sqrt(dx*dx+dy*dy)||1;
            bullets.push({ x:cx, y:cy+20, vx:(dx/len)*250, vy:(dy/len)*250, w:6, h:6, enemy:true, life:3, type:'boss' });
            playSFX('shoot', 0.2);
          }, i * 90);
        }
        b.attackTimer = 1.8;
        break;
      }
    }
    return;
  }

  if (b.bossType === 'serpent') {
    // ═══ RIVER SERPENT ATTACKS ═══
    const spatterns = p === 1 ? 4 : p === 2 ? 5 : 6;
    b.attackIdx = (b.attackIdx + 1) % spatterns;

    switch (b.attackIdx) {
      case 0: { // Water spout — vertical geyser columns
        b.mouthOpen = 1;
        const spoutCount = p === 3 ? 6 : p === 2 ? 4 : 3;
        for (let i = 0; i < spoutCount; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            const spoutX = player.x + (i - spoutCount/2) * 60 + (Math.random()-0.5)*30;
            for (let j = 0; j < 4; j++) {
              bullets.push({ x:spoutX, y:GROUND_Y - j*30, vx:(Math.random()-0.5)*20, vy:-200 - j*40, w:8, h:8, enemy:true, life:2.5, type:'boss' });
            }
            playSFX('shoot', 0.2);
          }, i * 150);
        }
        b.attackTimer = p === 3 ? 1.0 : 1.4;
        break;
      }
      case 1: { // Tail sweep — fast horizontal projectile
        b.mouthOpen = 0.5;
        screenShake(6, 0.4);
        sfxExplosion();
        const sweepY = player.y;
        const sweepCount = p === 3 ? 5 : 3;
        for (let i = 0; i < sweepCount; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            bullets.push({ x:boss.x + boss.w, y:sweepY + (i-1)*20, vx:-280, vy:(Math.random()-0.5)*30, w:16, h:8, enemy:true, life:3, type:'shockwave' });
          }, i * 80);
        }
        b.attackTimer = p === 3 ? 0.8 : 1.2;
        break;
      }
      case 2: { // Constrict — rings close in on player
        b.mouthOpen = 1;
        const ringCount = p === 3 ? 12 : p === 2 ? 8 : 6;
        const ringRadius = p === 3 ? 180 : 140;
        for (let i = 0; i < ringCount; i++) {
          const angle = (Math.PI * 2 * i) / ringCount;
          const rx = player.x + PW/2 + Math.cos(angle) * ringRadius;
          const ry = player.y + PH/2 + Math.sin(angle) * ringRadius;
          const spd = p === 3 ? 120 : 80;
          bullets.push({ x:rx, y:ry, vx:-Math.cos(angle)*spd, vy:-Math.sin(angle)*spd, w:7, h:7, enemy:true, life:2.5, type:'boss' });
        }
        playSFX('shoot', 0.4);
        b.attackTimer = p === 3 ? 1.2 : 1.6;
        break;
      }
      case 3: { // Poison spit — aimed toxic shots
        b.mouthOpen = 1;
        const spitCount = p === 3 ? 7 : p === 2 ? 5 : 3;
        for (let i = 0; i < spitCount; i++) {
          setTimeout(() => {
            if (!boss || boss.defeated) return;
            const dx = player.x - cx + (Math.random()-0.5)*40;
            const dy = player.y - cy + (Math.random()-0.5)*30;
            const len = Math.sqrt(dx*dx+dy*dy)||1;
            const spd = p === 3 ? 270 : 200;
            bullets.push({ x:cx, y:cy+20, vx:(dx/len)*spd, vy:(dy/len)*spd, w:8, h:8, enemy:true, life:3.5, type:'boss' });
            playSFX('shoot', 0.3);
          }, i * 120);
        }
        b.attackTimer = p === 3 ? 1.0 : 1.4;
        break;
      }
      case 4: { // Summon river minions (phase 2+)
        b.mouthOpen = 0.5;
        const minionCount = p >= 3 ? 4 : 3;
        for (let i = 0; i < minionCount; i++) {
          enemies.push({ x:b.x + (i-1)*50, y:b.y-10, w:28, h:24, vx:-50-Math.random()*40, vy:15, type:'flyer', hp:1, maxHp:1, shootTimer:1.5, alive:true, flash:0, anim:0 });
        }
        enemies.push({ x:b.baseX-50, y:GROUND_Y-28, w:26, h:28, vx:-70, vy:0, type:'soldier', hp:2, maxHp:2, shootTimer:1, alive:true, flash:0, anim:0 });
        if (p >= 3) {
          enemies.push({ x:b.baseX-80, y:GROUND_Y-22, w:22, h:22, vx:-90, vy:0, type:'runner', hp:1, maxHp:1, shootTimer:1.5, alive:true, flash:0, anim:0 });
        }
        playSFX('explode', 0.5);
        b.attackTimer = p === 3 ? 0.9 : 1.3;
        break;
      }
      case 5: { // Tidal wave — wall of projectiles (phase 3 only)
        b.mouthOpen = 1;
        screenShake(10, 0.6);
        sfxExplosion();
        for (let row = 0; row < 4; row++) {
          for (let i = 0; i < 6; i++) {
            setTimeout(() => {
              if (!boss || boss.defeated) return;
              const wy = GROUND_Y - 40 - row * 50 + (Math.random()-0.5)*20;
              bullets.push({ x:boss.x + boss.w + 20, y:wy, vx:-240, vy:(Math.random()-0.5)*20, w:12, h:12, enemy:true, life:3, type:'shockwave' });
            }, row * 100 + i * 60);
          }
        }
        b.attackTimer = 2.0;
        break;
      }
    }
    return;
  }

  // ═══ JUNGLE BORER ATTACKS (level 1) ═══
  const patterns = p === 1 ? 4 : p === 2 ? 4 : 6;
  b.attackIdx = (b.attackIdx + 1) % patterns;

  switch (b.attackIdx) {
    case 0: { // Spit — aimed projectiles
      b.mouthOpen = 1;
      const count = p === 3 ? 8 : p === 2 ? 5 : 3;
      for (let i = 0; i < count; i++) {
        setTimeout(() => {
          if (!boss || boss.defeated) return;
          const dx = player.x - cx, dy = player.y - cy;
          const len = Math.sqrt(dx*dx+dy*dy)||1;
          const spd = p === 3 ? 300 : 220;
          bullets.push({ x:cx-20, y:cy, vx:(dx/len)*spd, vy:(dy/len)*spd, w:8, h:8, enemy:true, life:4, type:'boss' });
          playSFX('shoot', 0.3);
        }, i * 180);
      }
      b.attackTimer = p === 3 ? 1.5 : 0.9;
      break;
    }
    case 1: { // Lunge forward
      b.lungeX = -(p === 3 ? 250 : 150);
      b.mouthOpen = 1;
      screenShake(6, 0.4);
      sfxExplosion();
      b.attackTimer = p === 3 ? 0.6 : 1.0;
      break;
    }
    case 2: { // Ground shockwave
      screenShake(5, 0.3);
      sfxExplosion();
      spawnBurst(cx - 30, GROUND_Y, 12, ['#8B6914','#ff4400','#ffaa00']);
      for (let i = 0; i < 8; i++) {
        setTimeout(() => {
          if (!boss || boss.defeated) return;
          bullets.push({ x: cx - 40 - i*50, y: GROUND_Y-12, vx: -180, vy: 0, w:14, h:14, enemy:true, life:2.5, type:'shockwave' });
        }, i * 80);
      }
      b.attackTimer = p === 3 ? 1.2 : 1.0;
      break;
    }
    case 3: { // Spawn minions from the hole
      b.mouthOpen = 0.5;
      const rx = b.baseX + 40;
      enemies.push({ x:rx, y:GROUND_Y-22, w:22, h:22, vx:-80, vy:0, type:'runner', hp:1, maxHp:1, shootTimer:1.5, alive:true, flash:0, anim:0 });
      enemies.push({ x:rx+30, y:GROUND_Y-28, w:26, h:28, vx:-60, vy:0, type:'soldier', hp:2, maxHp:2, shootTimer:1, alive:true, flash:0, anim:0 });
      if (p >= 2) {
        enemies.push({ x:game.cameraX+W*0.4, y:30, w:28, h:24, vx:-40, vy:20, type:'flyer', hp:1, maxHp:1, shootTimer:1.5, alive:true, flash:0, anim:0 });
      }
      playSFX('explode', 0.5);
      b.attackTimer = p === 3 ? 0.8 : 1.2;
      break;
    }
    case 4: { // Rage lunge — massive charge toward player + shockwave
      b.lungeX = -(p === 3 ? 300 : 200);
      b.mouthOpen = 1;
      screenShake(10, 0.6);
      sfxExplosion();
      setTimeout(() => {
        if (!boss || boss.defeated) return;
        for (let dir = -1; dir <= 1; dir += 2) {
          for (let i = 0; i < 5; i++) {
            setTimeout(() => {
              if (!boss || boss.defeated) return;
              bullets.push({ x: boss.x + boss.lungeX + dir*(30+i*45), y: GROUND_Y-12, vx: dir*180, vy: 0, w:14, h:14, enemy:true, life:2.5, type:'shockwave' });
            }, i * 70);
          }
        }
      }, 300);
      b.attackTimer = p === 3 ? 1.2 : 1.8;
      break;
    }
    case 5: { // Rapid spit barrage (phase 3)
      b.mouthOpen = 1;
      for (let i = 0; i < 8; i++) {
        setTimeout(() => {
          if (!boss || boss.defeated) return;
          const dx = player.x - cx + (Math.random()-0.5)*50;
          const dy = player.y - cy + (Math.random()-0.5)*30;
          const len = Math.sqrt(dx*dx+dy*dy)||1;
          bullets.push({ x:cx-20, y:cy, vx:(dx/len)*220, vy:(dy/len)*220, w:7, h:7, enemy:true, life:3, type:'boss' });
          playSFX('shoot', 0.2);
        }, i * 100);
      }
      b.attackTimer = 2.0;
      break;
    }
  }
}

function hitBoss(dmg, bx, by) {
  if (!boss || boss.defeated) return;
  boss.hp -= dmg;
  boss.flashTimer = 0.1;
  sfxHit();
  spawnBurst(bx, by, 4, ['#ff44ff','#44ffff','#ffff44']);
  spawnDmgNum(bx, by, `-${dmg}`, '#ff4444');
  if (boss.hp <= 0) {
    boss.defeated = true;
    game.score += 5000;
    const defeatMsgs = { canopy:'🏆 CANOPY GUARDIAN DEFEATED!', serpent:'🏆 RIVER SERPENT DEFEATED!', golem:'🏆 TEMPLE GOLEM DEFEATED!', wyrm:'🏆 MAGMA WYRM DEFEATED!' };
    setStatus(defeatMsgs[boss.bossType] || '🏆 JUNGLE BORER DEFEATED!');
    screenShake(12, 1.5);
    // Boss death drops — shower of pickups
    const bossDropX = boss.x + boss.w/2;
    const bossDropY = boss.y + boss.h/2;
    const weapons = ['spread','rapid','laser'];
    for (let d = 0; d < 3; d++) {
      pickups.push({ x: bossDropX + (d-1)*40, y: bossDropY - 20, type: 'life', w:18, h:18, life:20 });
    }
    for (let d = 0; d < 3; d++) {
      pickups.push({ x: bossDropX + (d-1)*50, y: bossDropY + 20, type: weapons[d], w:18, h:18, life:20 });
    }
    for (let i = 0; i < 15; i++) {
      setTimeout(() => {
        if (!boss) return;
        const ex = boss.x + (Math.random()-0.5)*120;
        const ey = boss.y + Math.random()*80;
        spawnBurst(ex, ey, 12, ['#ff2244','#ff8800','#ffff44','#44ffff','#fff']);
        sfxExplosion();
        screenShake(4, 0.2);
      }, i * 120);
    }
    setTimeout(() => {
      const wasBoss = boss;
      boss = null;
      // Always trigger wave clear if boss was defeated — don't gate on game.state
      if (wasBoss && wasBoss.defeated && game.state !== 'gameOver' && game.state !== 'continue') {
        if (game.state === 'dead') {
          // Player died during boss death — wait for respawn then clear
          const checkRespawn = setInterval(() => {
            if (game.state === 'playing') { clearInterval(checkRespawn); waveClear(); }
          }, 200);
        } else {
          waveClear();
        }
      }
    }, 2000);
    spawnDmgNum(boss.x + boss.w/2, boss.y, '+5000', '#ffff44');
    updateHUD();
  }
}

function drawBoss() {
  if (!boss || boss.defeated) return;
  const b = boss;
  const t = performance.now() / 1000;
  const sx = b.x - game.cameraX;
  const sy = b.y;
  const f = b.flashTimer > 0;
  const rage = b.phase === 3;
  const angry = b.phase >= 2;
  const s = 6;

  if (b.bossType === 'golem') {
    // ═══ TEMPLE GOLEM — massive stone construct ═══
    const headW = 180, headH = 150;
    // Grey/brown/amber palette, shifts to red when enraged
    const hi = f?'#fff': rage?'#cc6633': angry?'#bbaa55':'#998877';
    const mid = f?'#fff': rage?'#aa4422': angry?'#998844':'#776655';
    const shd = f?'#fff': rage?'#882211': angry?'#776633':'#554433';
    const arm = f?'#fff': rage?'#993322': angry?'#887733':'#665544';
    const glow = rage?'rgba(255,80,0,':'rgba(200,170,100,';

    // Clip to emergence during intro (rises from ground)
    const emerge = b.emergeProgress != null ? b.emergeProgress : 1;
    if (emerge < 0.05) return;
    ctx.save();
    if (emerge < 1) {
      const clipH = (GROUND_Y - sy) * emerge;
      ctx.beginPath(); ctx.rect(0, GROUND_Y - clipH - 20, W, clipH + 40); ctx.clip();
    }

    // ── Soft glow under boss ──
    ctx.save(); ctx.globalAlpha = 0.12;
    ctx.fillStyle = mid;
    ctx.beginPath(); ctx.ellipse(sx + headW/2, sy + headH + 10, headW*0.6, 8, 0, 0, Math.PI*2); ctx.fill();
    ctx.restore();

    // ── BODY — massive stone block with rune markings ──
    const bodyShape = [
      "0001111111111000",
      "0011111111111100",
      "0111111111111110",
      "1111111111111111",
      "1111111111111111",
      "1111111111111111",
      "1111111111111111",
      "1111111111111111",
      "1111111111111111",
      "1111111111111111",
      "1111111111111111",
      "0111111111111110",
      "0011111111111100",
    ];
    bodyShape.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        if (row[rx] === '1') {
          ctx.fillStyle = ry <= 3 ? hi : ry >= 10 ? shd : mid;
          ctx.fillRect(sx + rx * s * 1.9 + 2, sy + ry * s * 1.95, s * 1.9 + 0.5, s * 1.95 + 0.5);
        }
      }
    });

    // ── Rune cracks — glowing fractures across the entire body ──
    if (!f) {
      const runeGlow = rage ? '#ff4400' : angry ? '#ffaa44' : '#ccaa66';
      const runeAlpha = 0.5 + 0.4 * Math.sin(t * 3);
      ctx.globalAlpha = runeAlpha;
      ctx.strokeStyle = runeGlow;
      ctx.lineWidth = rage ? 3 : 2;
      ctx.beginPath();
      // Major horizontal cracks
      ctx.moveTo(sx + 20, sy + 45); ctx.lineTo(sx + 100, sy + 50); ctx.lineTo(sx + 160, sy + 43);
      ctx.moveTo(sx + 30, sy + 80); ctx.lineTo(sx + 90, sy + 85); ctx.lineTo(sx + 150, sy + 78);
      ctx.moveTo(sx + 15, sy + 115); ctx.lineTo(sx + 80, sy + 120); ctx.lineTo(sx + 165, sy + 112);
      // Major vertical cracks
      ctx.moveTo(sx + 50, sy + 20); ctx.lineTo(sx + 55, sy + 70); ctx.lineTo(sx + 48, sy + 130);
      ctx.moveTo(sx + 130, sy + 15); ctx.lineTo(sx + 125, sy + 65); ctx.lineTo(sx + 135, sy + 125);
      // Diagonal fractures
      ctx.moveTo(sx + 25, sy + 30); ctx.lineTo(sx + 60, sy + 60);
      ctx.moveTo(sx + 155, sy + 35); ctx.lineTo(sx + 120, sy + 70);
      ctx.moveTo(sx + 70, sy + 90); ctx.lineTo(sx + 110, sy + 130);
      ctx.stroke();
      // Glow nodes at crack intersections
      ctx.fillStyle = runeGlow;
      const glowSize = rage ? 5 : 3;
      ctx.fillRect(sx + 53, sy + 48, glowSize, glowSize);
      ctx.fillRect(sx + 128, sy + 43, glowSize, glowSize);
      ctx.fillRect(sx + 88, sy + 83, glowSize, glowSize);
      ctx.fillRect(sx + 55, sy + 68, glowSize, glowSize);
      ctx.fillRect(sx + 125, sy + 63, glowSize, glowSize);
      ctx.fillRect(sx + 78, sy + 118, glowSize, glowSize);
      ctx.globalAlpha = 1;
    }

    // ── ARMS — massive stone pillars with boulder fists ──
    const armSway = Math.sin(t * (rage ? 2.5 : 1.2)) * 10;
    ctx.fillStyle = f ? '#fff' : arm;
    // Left arm — upper
    ctx.fillRect(sx - 45, sy + 25 + armSway, s*7, s*5);
    // Left arm — forearm
    ctx.fillRect(sx - 60, sy + 40 + armSway, s*6, s*7);
    // Left fist — massive boulder
    ctx.fillStyle = f ? '#fff' : shd;
    ctx.fillRect(sx - 70, sy + 58 + armSway, s*8, s*7);
    ctx.fillRect(sx - 65, sy + 55 + armSway, s*7, s*2); // knuckle ridge
    // Right arm — upper
    ctx.fillStyle = f ? '#fff' : arm;
    ctx.fillRect(sx + headW + 5, sy + 25 - armSway, s*7, s*5);
    // Right arm — forearm
    ctx.fillRect(sx + headW + 18, sy + 40 - armSway, s*6, s*7);
    // Right fist — massive boulder
    ctx.fillStyle = f ? '#fff' : shd;
    ctx.fillRect(sx + headW + 22, sy + 58 - armSway, s*8, s*7);
    ctx.fillRect(sx + headW + 24, sy + 55 - armSway, s*7, s*2); // knuckle ridge

    // ── EYES — glowing amber runes ──
    const eyeColor = rage ? '#ff2200' : angry ? '#ffaa00' : '#ccaa44';
    ctx.fillStyle = '#222';
    ctx.fillRect(sx + 35, sy + 30, s*5, s*4);
    ctx.fillRect(sx + headW - 65, sy + 30, s*5, s*4);
    ctx.fillStyle = f ? '#fff' : eyeColor;
    ctx.fillRect(sx + 37, sy + 32, s*4, s*3);
    ctx.fillRect(sx + headW - 63, sy + 32, s*4, s*3);
    // Eye glow
    if (!f) {
      ctx.globalAlpha = 0.3 + 0.2 * Math.sin(t * 4);
      ctx.fillStyle = eyeColor;
      ctx.fillRect(sx + 31, sy + 26, s*6, s*5);
      ctx.fillRect(sx + headW - 69, sy + 26, s*6, s*5);
      ctx.globalAlpha = 1;
    }

    // ── BROW — heavy stone ridge ──
    ctx.fillStyle = f ? '#fff' : shd;
    ctx.fillRect(sx + 29, sy + 25, s*6.5, s*1.5);
    ctx.fillRect(sx + headW - 69, sy + 25, s*6.5, s*1.5);

    // ── MOUTH — stone crack ──
    const mOpen = (b.mouthOpen || 0) * 20;
    ctx.fillStyle = '#1a0a04';
    ctx.fillRect(sx + 40, sy + headH - 55, headW - 80, 10 + mOpen);
    // Stone teeth
    ctx.fillStyle = '#998877';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(sx + 45 + i * ((headW - 90) / 6), sy + headH - 55, s*2, s*2);
    }

    // ── Crown — stone spikes on top ──
    ctx.fillStyle = f ? '#fff' : (rage ? '#cc4422' : angry ? '#bbaa44' : '#887766');
    ctx.fillRect(sx + headW/2 - 8, sy - s*5, s*3, s*6);
    ctx.fillRect(sx + 25, sy - s*3, s*2.5, s*4);
    ctx.fillRect(sx + headW - 40, sy - s*3, s*2.5, s*4);

    // ── LEGS — massive stone pillars planted on ground ──
    const legTopY = sy + headH - 10;
    const legH = GROUND_Y - legTopY; // extend all the way to the ground
    // Left leg — thick pillar
    ctx.fillStyle = f ? '#fff' : shd;
    ctx.fillRect(sx + 20, legTopY, s*6, legH);
    // Left leg inner detail
    ctx.fillStyle = f ? '#fff' : mid;
    ctx.fillRect(sx + 24, legTopY + 4, s*4, legH - 8);
    // Left foot — wide stone base
    ctx.fillStyle = f ? '#fff' : arm;
    ctx.fillRect(sx + 10, GROUND_Y - s*3, s*9, s*3);
    // Right leg — thick pillar
    ctx.fillStyle = f ? '#fff' : shd;
    ctx.fillRect(sx + headW - 56, legTopY, s*6, legH);
    // Right leg inner detail
    ctx.fillStyle = f ? '#fff' : mid;
    ctx.fillRect(sx + headW - 52, legTopY + 4, s*4, legH - 8);
    // Right foot — wide stone base
    ctx.fillStyle = f ? '#fff' : arm;
    ctx.fillRect(sx + headW - 64, GROUND_Y - s*3, s*9, s*3);
    // Leg rune cracks
    if (!f) {
      const legRuneAlpha = 0.3 + 0.2 * Math.sin(t * 4);
      ctx.globalAlpha = legRuneAlpha;
      ctx.fillStyle = rage ? '#ff4400' : angry ? '#ffaa44' : '#ccaa66';
      ctx.fillRect(sx + 32, legTopY + 15, 3, legH * 0.4);
      ctx.fillRect(sx + headW - 44, legTopY + 20, 3, legH * 0.35);
      ctx.globalAlpha = 1;
    }

    // ── RAGE AURA ──
    if (angry && !f) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4);
      ctx.fillStyle = glow + (0.06*pulse).toFixed(3) + ')';
      ctx.fillRect(sx - 50, sy - 20, headW + 100, headH + 40);
    }

    ctx.restore();

    // ── RED ALERT FLASH ──
    if (b._redFlash > 0) {
      ctx.fillStyle = `rgba(200,100,0,${(b._redFlash * 0.3).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
      b._redFlash = Math.max(0, b._redFlash - 0.02);
    }

    // ── BOSS TITLE CARD ──
    if (b.introState === 'title') {
      const ta = Math.min(1, b.introTimer * 1.5);
      ctx.fillStyle = `rgba(0,0,0,${(0.6*ta).toFixed(2)})`;
      ctx.fillRect(0, H*0.3, W, 130);
      ctx.fillStyle = `rgba(200,170,100,${(0.8*ta).toFixed(2)})`;
      ctx.fillRect(0, H*0.3, W, 3); ctx.fillRect(0, H*0.3+127, W, 3);
      ctx.font = 'bold 16px "Press Start 2P", monospace';
      ctx.fillStyle = `rgba(200,170,100,${ta.toFixed(2)})`;
      ctx.textAlign = 'center';
      ctx.fillText('⚠️  BOSS  ⚠️', W/2, H*0.3+35);
      ctx.font = 'bold 28px "Press Start 2P", monospace';
      ctx.fillStyle = `rgba(255,255,255,${ta.toFixed(2)})`;
      ctx.fillText('TEMPLE GOLEM', W/2, H*0.3+80);
      ctx.font = '11px "Press Start 2P", monospace';
      ctx.fillStyle = `rgba(200,170,100,${(ta*0.8).toFixed(2)})`;
      ctx.fillText('ETERNAL GUARDIAN', W/2, H*0.3+110);
      ctx.textAlign = 'left';
    }

    // ── HP BAR ──
    const gbarW = 400, gbarX = W/2 - 200, gbarY = 20;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(gbarX - 4, gbarY - 4, gbarW + 8, 22);
    const ghpFrac = Math.max(0, b.hp / b.maxHp);
    const ghpCol = ghpFrac > 0.5 ? '#ccaa44' : ghpFrac > 0.2 ? '#ff8844' : '#ff3333';
    ctx.fillStyle = ghpCol;
    ctx.fillRect(gbarX, gbarY, gbarW * ghpFrac, 14);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1; ctx.strokeRect(gbarX, gbarY, gbarW, 14);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    const glabel = rage ? '💀 TEMPLE GOLEM [DESPERATE]' : angry ? '⚡ TEMPLE GOLEM [ENRAGED]' : '🗿 TEMPLE GOLEM';
    ctx.fillText(glabel, W/2, gbarY - 6);
    ctx.textAlign = 'left';
    return;
  }

  if (b.bossType === 'wyrm') {
    // ═══ MAGMA WYRM — dragon-like creature wreathed in fire ═══
    const headW = 150, headH = 130;
    // Red/orange/black palette, glowing cracks
    const hi = f?'#fff': rage?'#ff4400': angry?'#ff8844':'#cc4422';
    const mid = f?'#fff': rage?'#cc2200': angry?'#cc6633':'#992211';
    const shd = f?'#fff': rage?'#881100': angry?'#884422':'#661100';
    const arm = f?'#fff': rage?'#dd3300': angry?'#bb5533':'#aa2211';
    const glow = rage?'rgba(255,40,0,':'rgba(255,100,0,';

    // Clip to emergence during intro
    const emerge = b.emergeProgress != null ? b.emergeProgress : 1;
    if (emerge < 0.05) return;
    ctx.save();
    if (emerge < 1) {
      const clipH = (GROUND_Y - sy) * emerge + 40;
      ctx.beginPath(); ctx.rect(0, GROUND_Y - clipH, W, clipH + 40); ctx.clip();
    }

    // ── Soft glow under boss ──
    ctx.save(); ctx.globalAlpha = 0.18;
    ctx.fillStyle = mid;
    ctx.beginPath(); ctx.ellipse(sx + headW/2, sy + headH + 10, headW*0.7, 12, 0, 0, Math.PI*2); ctx.fill();
    ctx.restore();

    // ── WINGS — bat-like, fiery ──
    const wingFlap = Math.sin((b.wingAngle || 0)) * 22;
    const wingSpan = rage ? 100 : 80;
    // Left wing
    ctx.fillStyle = f ? '#fff' : arm;
    ctx.beginPath();
    ctx.moveTo(sx + 10, sy + 25);
    ctx.lineTo(sx - wingSpan, sy + 5 + wingFlap);
    ctx.lineTo(sx - wingSpan + 25, sy + 55 + wingFlap * 0.5);
    ctx.lineTo(sx + 10, sy + 65);
    ctx.fill();
    ctx.fillStyle = f ? '#fff' : hi;
    ctx.beginPath();
    ctx.moveTo(sx + 10, sy + 30);
    ctx.lineTo(sx - wingSpan + 15, sy + 12 + wingFlap);
    ctx.lineTo(sx + 10, sy + 50);
    ctx.fill();
    // Wing ember tips
    if (!f) {
      ctx.fillStyle = '#ffaa00';
      for (let i = 0; i < 4; i++) {
        const fx = sx - wingSpan + i * 20;
        const fy = sy + 3 + wingFlap + i * 10;
        ctx.fillRect(fx, fy, 6, 4);
      }
    }
    // Right wing
    ctx.fillStyle = f ? '#fff' : arm;
    ctx.beginPath();
    ctx.moveTo(sx + headW - 10, sy + 25);
    ctx.lineTo(sx + headW + wingSpan, sy + 5 + wingFlap);
    ctx.lineTo(sx + headW + wingSpan - 25, sy + 55 + wingFlap * 0.5);
    ctx.lineTo(sx + headW - 10, sy + 65);
    ctx.fill();
    ctx.fillStyle = f ? '#fff' : hi;
    ctx.beginPath();
    ctx.moveTo(sx + headW - 10, sy + 30);
    ctx.lineTo(sx + headW + wingSpan - 15, sy + 12 + wingFlap);
    ctx.lineTo(sx + headW - 10, sy + 50);
    ctx.fill();
    if (!f) {
      ctx.fillStyle = '#ffaa00';
      for (let i = 0; i < 4; i++) {
        const fx = sx + headW + wingSpan - 6 - i * 20;
        const fy = sy + 3 + wingFlap + i * 10;
        ctx.fillRect(fx, fy, 6, 4);
      }
    }

    // ── TAIL — serpentine, trailing fire ──
    const tailSegs = 8;
    for (let i = tailSegs; i >= 1; i--) {
      const frac = i / tailSegs;
      const tailX = sx + headW/2 + frac * 80 + Math.sin(t * 2 + i * 0.5) * (10 + frac * 15);
      const tailY = sy + headH * 0.7 + frac * 60;
      const tailR = (1 - frac * 0.5) * 18;
      ctx.fillStyle = f ? '#fff' : (frac < 0.3 ? hi : frac < 0.7 ? mid : shd);
      ctx.beginPath(); ctx.arc(tailX, tailY, tailR, 0, Math.PI*2); ctx.fill();
      if (!f && i % 2 === 0) {
        ctx.fillStyle = '#ffaa00';
        ctx.fillRect(tailX - 3, tailY - 2, 4, 3);
      }
    }

    // ── HEAD — dragon-like Moltling blob ──
    const headShape = [
      "00011111111000",
      "00111111111100",
      "01111111111110",
      "11111111111111",
      "11111111111111",
      "11111111111111",
      "11111111111111",
      "11111111111111",
      "01111111111110",
      "00111111111100",
      "00011111111000",
    ];
    headShape.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        if (row[rx] === '1') {
          ctx.fillStyle = ry <= 3 ? hi : ry >= 8 ? shd : mid;
          ctx.fillRect(sx + rx * s * 1.7 + 2, sy + ry * s * 1.9, s * 1.7 + 0.5, s * 1.9 + 0.5);
        }
      }
    });

    // ── Lava cracks on body ──
    if (!f) {
      const crackGlow = 0.5 + 0.3 * Math.sin(t * 5);
      ctx.globalAlpha = crackGlow;
      ctx.fillStyle = '#ff6600';
      ctx.fillRect(sx + 30, sy + 20, 2, 30);
      ctx.fillRect(sx + 50, sy + 35, 25, 2);
      ctx.fillRect(sx + 90, sy + 15, 2, 25);
      ctx.fillRect(sx + 110, sy + 40, 20, 2);
      ctx.fillRect(sx + 65, sy + 55, 2, 20);
      ctx.globalAlpha = 1;
    }

    // ── HORNS — curved dragon horns ──
    ctx.fillStyle = f ? '#fff' : (rage ? '#ff4400' : angry ? '#cc6633' : '#882211');
    ctx.fillRect(sx + 15, sy - s*6, s*2.5, s*7);
    ctx.fillRect(sx + 8, sy - s*7, s*2, s*3);
    ctx.fillRect(sx + headW - 30, sy - s*6, s*2.5, s*7);
    ctx.fillRect(sx + headW - 22, sy - s*7, s*2, s*3);

    // ── EYES — glowing orange/red, fierce ──
    const eyeColor = rage ? '#ff0000' : angry ? '#ff6600' : '#ffaa00';
    ctx.fillStyle = '#000';
    ctx.fillRect(sx + 25, sy + 22, s*5, s*4);
    ctx.fillRect(sx + headW - 55, sy + 22, s*5, s*4);
    ctx.fillStyle = f ? '#fff' : eyeColor;
    ctx.fillRect(sx + 27, sy + 24, s*4, s*3);
    ctx.fillRect(sx + headW - 53, sy + 24, s*4, s*3);
    ctx.fillStyle = '#000';
    ctx.fillRect(sx + 31, sy + 25, s*1.5, s*2.5);
    ctx.fillRect(sx + headW - 47, sy + 25, s*1.5, s*2.5);
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx + 27, sy + 22, s*1.2, s*1.2);
    ctx.fillRect(sx + headW - 53, sy + 22, s*1.2, s*1.2);

    // ── BROW ──
    ctx.fillStyle = f ? '#fff' : shd;
    ctx.fillRect(sx + 20, sy + 19, s*6, s*1.2);
    ctx.fillRect(sx + headW - 58, sy + 19, s*6, s*1.2);

    // ── MOUTH — with fire fangs ──
    const mOpen = (b.mouthOpen || 0) * 25;
    ctx.fillStyle = '#1a0400';
    ctx.fillRect(sx + 25, sy + headH - 50, headW - 50, 12 + mOpen);
    // Lava glow inside mouth
    if (mOpen > 5 && !f) {
      ctx.fillStyle = '#ff4400';
      ctx.fillRect(sx + 30, sy + headH - 48, headW - 60, 8 + mOpen * 0.5);
    }
    // Fangs
    ctx.fillStyle = '#eee';
    ctx.fillRect(sx + 30, sy + headH - 50, s*2, s*4);
    ctx.fillRect(sx + headW - 42, sy + headH - 50, s*2, s*4);
    for (let i = 1; i < 4; i++) {
      ctx.fillRect(sx + 30 + i * ((headW - 72) / 4), sy + headH - 50, s*1.2, s*2.5);
    }

    // ── CLAWS — dragon talons hanging below ──
    const clawAnim = Math.sin(t * 2) * 5;
    ctx.fillStyle = f ? '#fff' : shd;
    ctx.fillRect(sx + 25, sy + headH - 10, s*2, s*4 + clawAnim);
    ctx.fillRect(sx + 40, sy + headH - 5, s*2, s*3 + clawAnim);
    ctx.fillRect(sx + headW - 37, sy + headH - 10, s*2, s*4 - clawAnim);
    ctx.fillRect(sx + headW - 52, sy + headH - 5, s*2, s*3 - clawAnim);

    // ── BLUSH ──
    if (!f) {
      ctx.fillStyle = 'rgba(255,150,50,0.2)';
      ctx.beginPath(); ctx.arc(sx + 18, sy + 45, 7, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + headW - 18, sy + 45, 7, 0, Math.PI*2); ctx.fill();
    }

    // ── RAGE AURA ──
    if (angry && !f) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4);
      ctx.fillStyle = glow + (0.06*pulse).toFixed(3) + ')';
      ctx.fillRect(sx - 50, sy - 30, headW + 100, headH + 60);
    }

    ctx.restore();

    // ── RED ALERT FLASH ──
    if (b._redFlash > 0) {
      ctx.fillStyle = `rgba(255,40,0,${(b._redFlash * 0.3).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
      b._redFlash = Math.max(0, b._redFlash - 0.02);
    }

    // ── BOSS TITLE CARD ──
    if (b.introState === 'title') {
      const ta = Math.min(1, b.introTimer * 1.5);
      ctx.fillStyle = `rgba(0,0,0,${(0.6*ta).toFixed(2)})`;
      ctx.fillRect(0, H*0.3, W, 130);
      ctx.fillStyle = `rgba(255,100,0,${(0.8*ta).toFixed(2)})`;
      ctx.fillRect(0, H*0.3, W, 3); ctx.fillRect(0, H*0.3+127, W, 3);
      ctx.font = 'bold 16px "Press Start 2P", monospace';
      ctx.fillStyle = `rgba(255,100,0,${ta.toFixed(2)})`;
      ctx.textAlign = 'center';
      ctx.fillText('⚠️  BOSS  ⚠️', W/2, H*0.3+35);
      ctx.font = 'bold 28px "Press Start 2P", monospace';
      ctx.fillStyle = `rgba(255,255,255,${ta.toFixed(2)})`;
      ctx.fillText('MAGMA WYRM', W/2, H*0.3+80);
      ctx.font = '11px "Press Start 2P", monospace';
      ctx.fillStyle = `rgba(255,120,0,${(ta*0.8).toFixed(2)})`;
      ctx.fillText('HEART OF THE VOLCANO', W/2, H*0.3+110);
      ctx.textAlign = 'left';
    }

    // ── HP BAR ──
    const wbarW = 400, wbarX = W/2 - 200, wbarY = 20;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(wbarX - 4, wbarY - 4, wbarW + 8, 22);
    const whpFrac = Math.max(0, b.hp / b.maxHp);
    const whpCol = whpFrac > 0.5 ? '#ff8800' : whpFrac > 0.2 ? '#ff4400' : '#ff0000';
    ctx.fillStyle = whpCol;
    ctx.fillRect(wbarX, wbarY, wbarW * whpFrac, 14);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1; ctx.strokeRect(wbarX, wbarY, wbarW, 14);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    const wlabel = rage ? '💀 MAGMA WYRM [DESPERATE]' : angry ? '⚡ MAGMA WYRM [ENRAGED]' : '🐉 MAGMA WYRM';
    ctx.fillText(wlabel, W/2, wbarY - 6);
    ctx.textAlign = 'left';
    return;
  }

  if (b.bossType === 'canopy') {
    // ═══ CANOPY GUARDIAN — large bird-beast in the treetops ═══
    const headW = 150, headH = 130;
    // Canopy color palette — greens/teals, shifts to amber/red when enraged
    const hi = f?'#fff': rage?'#ff8844': angry?'#ddcc44':'#44ddaa';
    const mid = f?'#fff': rage?'#cc5522': angry?'#bbaa33':'#22aa88';
    const shd = f?'#fff': rage?'#993311': angry?'#887722':'#117755';
    const arm = f?'#fff': rage?'#bb4411': angry?'#aa9922':'#1a9966';
    const glow = rage?'rgba(255,80,0,':'rgba(0,255,160,';

    // Clip to emergence during intro (descends from above)
    const emerge = b.emergeProgress != null ? b.emergeProgress : 1;
    if (emerge < 0.05) return;
    ctx.save();
    if (emerge < 1) {
      const clipH = headH * 2 * emerge;
      ctx.beginPath(); ctx.rect(0, sy - 20, W, clipH + 40); ctx.clip();
    }

    // ── Soft glow under boss ──
    ctx.save(); ctx.globalAlpha = 0.15;
    ctx.fillStyle = mid;
    ctx.beginPath(); ctx.ellipse(sx + headW/2, sy + headH + 10, headW*0.7, 10, 0, 0, Math.PI*2); ctx.fill();
    ctx.restore();

    // ── WINGS — large, flapping ──
    const wingFlap = Math.sin((b.wingAngle || 0)) * 20;
    const wingSpan = rage ? 90 : 70;
    // Left wing
    ctx.fillStyle = f ? '#fff' : arm;
    ctx.beginPath();
    ctx.moveTo(sx + 10, sy + 30);
    ctx.lineTo(sx - wingSpan, sy + 10 + wingFlap);
    ctx.lineTo(sx - wingSpan + 20, sy + 50 + wingFlap * 0.5);
    ctx.lineTo(sx + 10, sy + 60);
    ctx.fill();
    ctx.fillStyle = f ? '#fff' : hi;
    ctx.beginPath();
    ctx.moveTo(sx + 10, sy + 30);
    ctx.lineTo(sx - wingSpan + 10, sy + 15 + wingFlap);
    ctx.lineTo(sx + 10, sy + 45);
    ctx.fill();
    // Wing feather tips
    ctx.fillStyle = f ? '#fff' : shd;
    for (let i = 0; i < 4; i++) {
      const fx = sx - wingSpan + i * 18;
      const fy = sy + 5 + wingFlap + i * 8;
      ctx.fillRect(fx, fy, 8, 4);
    }

    // Right wing
    ctx.fillStyle = f ? '#fff' : arm;
    ctx.beginPath();
    ctx.moveTo(sx + headW - 10, sy + 30);
    ctx.lineTo(sx + headW + wingSpan, sy + 10 + wingFlap);
    ctx.lineTo(sx + headW + wingSpan - 20, sy + 50 + wingFlap * 0.5);
    ctx.lineTo(sx + headW - 10, sy + 60);
    ctx.fill();
    ctx.fillStyle = f ? '#fff' : hi;
    ctx.beginPath();
    ctx.moveTo(sx + headW - 10, sy + 30);
    ctx.lineTo(sx + headW + wingSpan - 10, sy + 15 + wingFlap);
    ctx.lineTo(sx + headW - 10, sy + 45);
    ctx.fill();
    ctx.fillStyle = f ? '#fff' : shd;
    for (let i = 0; i < 4; i++) {
      const fx = sx + headW + wingSpan - 8 - i * 18;
      const fy = sy + 5 + wingFlap + i * 8;
      ctx.fillRect(fx, fy, 8, 4);
    }

    // ── TAIL FEATHERS — trailing behind ──
    const tailWave = Math.sin(t * 2) * 8;
    ctx.fillStyle = f ? '#fff' : shd;
    ctx.fillRect(sx + headW/2 - 20, sy + headH - 5, 40, s*3);
    ctx.fillStyle = f ? '#fff' : arm;
    ctx.fillRect(sx + headW/2 - 12, sy + headH + 8 + tailWave, 6, s*4);
    ctx.fillRect(sx + headW/2 + 6, sy + headH + 8 - tailWave, 6, s*4);
    ctx.fillRect(sx + headW/2 - 3, sy + headH + 12, 6, s*5);

    // ── BODY — Moltling blob shape (same pixel art technique) ──
    const bodyShape = [
      "000111111111000",
      "001111111111100",
      "011111111111110",
      "111111111111111",
      "111111111111111",
      "111111111111111",
      "111111111111111",
      "111111111111111",
      "011111111111110",
      "001111111111100",
      "000111111111000",
    ];
    bodyShape.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        if (row[rx] === '1') {
          ctx.fillStyle = ry <= 3 ? hi : ry >= 8 ? shd : mid;
          ctx.fillRect(sx + rx * s * 1.7, sy + ry * s * 2 + 5, s * 1.7 + 0.5, s * 2 + 0.5);
        }
      }
    });

    // ── CREST — feathered crown on top ──
    ctx.fillStyle = f ? '#fff' : (rage ? '#ff4422' : angry ? '#ffcc22' : '#22ffaa');
    ctx.fillRect(sx + headW/2 - 8, sy - s*4, s*2.5, s*5);
    ctx.fillRect(sx + headW/2 - 18, sy - s*3, s*2, s*4);
    ctx.fillRect(sx + headW/2 + 8, sy - s*3, s*2, s*4);
    // Crest tips
    ctx.fillStyle = f ? '#fff' : hi;
    ctx.fillRect(sx + headW/2 - 8, sy - s*5, s*2.5, s*2);
    ctx.fillRect(sx + headW/2 - 18, sy - s*4, s*2, s*2);
    ctx.fillRect(sx + headW/2 + 8, sy - s*4, s*2, s*2);

    // ── EYES — large, fierce Moltling eyes ──
    const eyeColor = rage ? '#ff0000' : angry ? '#ffaa00' : '#44ffcc';
    // Left eye
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx + 24, sy + 30, s*5, s*4.5);
    ctx.fillStyle = f ? '#fff' : eyeColor;
    ctx.fillRect(sx + 26, sy + 33, s*4, s*3.5);
    ctx.fillStyle = '#000';
    ctx.fillRect(sx + 29, sy + 35, s*2.5, s*2.5);
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx + 27, sy + 31, s*1.5, s*1.5);
    // Right eye
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx + headW - 54, sy + 30, s*5, s*4.5);
    ctx.fillStyle = f ? '#fff' : eyeColor;
    ctx.fillRect(sx + headW - 52, sy + 33, s*4, s*3.5);
    ctx.fillStyle = '#000';
    ctx.fillRect(sx + headW - 49, sy + 35, s*2.5, s*2.5);
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx + headW - 52, sy + 31, s*1.5, s*1.5);

    // ── BROW ──
    ctx.fillStyle = f ? '#fff' : shd;
    ctx.fillRect(sx + 20, sy + 27, s*6, s*1.2);
    ctx.fillRect(sx + headW - 58, sy + 27, s*6, s*1.2);

    // ── BEAK — sharp, curved ──
    const mOpen = (b.mouthOpen || 0) * 20;
    ctx.fillStyle = rage ? '#cc6622' : '#ddaa44';
    // Upper beak
    ctx.beginPath();
    ctx.moveTo(sx + headW/2 - 15, sy + 55);
    ctx.lineTo(sx + headW/2, sy + 68 + mOpen/2);
    ctx.lineTo(sx + headW/2 + 15, sy + 55);
    ctx.fill();
    // Lower beak
    if (mOpen > 2) {
      ctx.fillStyle = '#1a0808';
      ctx.beginPath();
      ctx.moveTo(sx + headW/2 - 10, sy + 60 + mOpen/2);
      ctx.lineTo(sx + headW/2, sy + 58);
      ctx.lineTo(sx + headW/2 + 10, sy + 60 + mOpen/2);
      ctx.fill();
    }

    // ── TALONS — hanging below ──
    const talonAnim = Math.sin(t * 2) * 5;
    ctx.fillStyle = f ? '#fff' : '#887744';
    // Left talon
    ctx.fillRect(sx + 30, sy + headH - 10, s*1.5, s*4 + talonAnim);
    ctx.fillRect(sx + 25, sy + headH + 10 + talonAnim, s*1, s*2);
    ctx.fillRect(sx + 38, sy + headH + 10 + talonAnim, s*1, s*2);
    // Right talon
    ctx.fillRect(sx + headW - 40, sy + headH - 10, s*1.5, s*4 - talonAnim);
    ctx.fillRect(sx + headW - 45, sy + headH + 10 - talonAnim, s*1, s*2);
    ctx.fillRect(sx + headW - 32, sy + headH + 10 - talonAnim, s*1, s*2);

    // ── BLUSH ──
    if (!f) {
      ctx.fillStyle = 'rgba(255,180,150,0.2)';
      ctx.beginPath(); ctx.arc(sx + 18, sy + 52, 7, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + headW - 18, sy + 52, 7, 0, Math.PI*2); ctx.fill();
    }

    // ── RAGE AURA ──
    if (angry && !f) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4);
      ctx.fillStyle = glow + (0.06*pulse).toFixed(3) + ')';
      ctx.fillRect(sx - 50, sy - 30, headW + 100, headH + 60);
    }

    ctx.restore();

    // ── RED ALERT FLASH ──
    if (b._redFlash > 0) {
      ctx.fillStyle = `rgba(255,0,0,${(b._redFlash * 0.3).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
      b._redFlash = Math.max(0, b._redFlash - 0.02);
    }

    // ── BOSS TITLE CARD ──
    if (b.introState === 'title') {
      const ta = Math.min(1, b.introTimer * 1.5);
      ctx.fillStyle = `rgba(0,0,0,${(0.6*ta).toFixed(2)})`;
      ctx.fillRect(0, H*0.3, W, 130);
      ctx.fillStyle = `rgba(68,255,170,${(0.8*ta).toFixed(2)})`;
      ctx.fillRect(0, H*0.3, W, 3); ctx.fillRect(0, H*0.3+127, W, 3);
      ctx.font = 'bold 16px "Press Start 2P", monospace';
      ctx.fillStyle = `rgba(68,255,136,${ta.toFixed(2)})`;
      ctx.textAlign = 'center';
      ctx.fillText('⚠️  BOSS  ⚠️', W/2, H*0.3+35);
      ctx.font = 'bold 28px "Press Start 2P", monospace';
      ctx.fillStyle = `rgba(255,255,255,${ta.toFixed(2)})`;
      ctx.fillText('CANOPY GUARDIAN', W/2, H*0.3+80);
      ctx.font = '11px "Press Start 2P", monospace';
      ctx.fillStyle = `rgba(68,255,170,${(ta*0.8).toFixed(2)})`;
      ctx.fillText('TERROR FROM ABOVE', W/2, H*0.3+110);
      ctx.textAlign = 'left';
    }

    // ── HP BAR ──
    const barW = 400, barX = W/2 - 200, barY = 20;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(barX - 4, barY - 4, barW + 8, 22);
    const hpFrac = Math.max(0, b.hp / b.maxHp);
    const hpCol = hpFrac > 0.5 ? '#44ff44' : hpFrac > 0.2 ? '#ffaa00' : '#ff3333';
    ctx.fillStyle = hpCol;
    ctx.fillRect(barX, barY, barW * hpFrac, 14);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1; ctx.strokeRect(barX, barY, barW, 14);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    const clabel = rage ? '💀 CANOPY GUARDIAN [DESPERATE]' : angry ? '⚡ CANOPY GUARDIAN [ENRAGED]' : '🦅 CANOPY GUARDIAN';
    ctx.fillText(clabel, W/2, barY - 6);
    ctx.textAlign = 'left';
    return;
  }

  if (b.bossType === 'serpent') {
    // ═══ RIVER SERPENT — serpentine creature from the depths ═══
    const headW = 140, headH = 120;
    // Blue/teal/purple palette, shifts to red/magenta when enraged
    const hi = f?'#fff': rage?'#cc44ff': angry?'#6688ff':'#44dddd';
    const mid = f?'#fff': rage?'#8822cc': angry?'#4466cc':'#22aabb';
    const shd = f?'#fff': rage?'#5511aa': angry?'#224488':'#117788';
    const arm = f?'#fff': rage?'#aa33dd': angry?'#5577dd':'#1a99aa';
    const glow = rage?'rgba(180,40,255,':'rgba(0,200,220,';

    // Clip to emergence during intro (rises from below)
    const emerge = b.emergeProgress != null ? b.emergeProgress : 1;
    if (emerge < 0.05) return;
    ctx.save();
    if (emerge < 1) {
      const clipH = (GROUND_Y - sy) * emerge;
      ctx.beginPath(); ctx.rect(0, GROUND_Y - clipH - 20, W, clipH + 40); ctx.clip();
    }

    // ── Soft glow under boss ──
    ctx.save(); ctx.globalAlpha = 0.15;
    ctx.fillStyle = mid;
    ctx.beginPath(); ctx.ellipse(sx + headW/2, sy + headH + 10, headW*0.7, 10, 0, 0, Math.PI*2); ctx.fill();
    ctx.restore();

    // ── BODY COILS — serpentine segments curving from tail to head ──
    const segCount = 12;
    for (let i = segCount; i >= 1; i--) {
      const frac = i / segCount;
      const segX = sx + headW/2 + Math.sin((b.coilAngle || 0) + i * 0.7) * (25 + frac * 30);
      const segY = sy + headH * 0.6 + frac * (GROUND_Y - 40 - sy - headH * 0.6);
      const segR = (1 - frac * 0.4) * 28;
      // Scale pattern
      ctx.fillStyle = f ? '#fff' : (frac < 0.3 ? hi : frac < 0.7 ? mid : shd);
      ctx.beginPath(); ctx.arc(segX, segY, segR, 0, Math.PI*2); ctx.fill();
      // Scale highlight
      ctx.fillStyle = f ? '#fff' : hi;
      ctx.beginPath(); ctx.arc(segX - segR*0.2, segY - segR*0.3, segR*0.4, 0, Math.PI*2); ctx.fill();
      // Scale details
      if (!f && i % 2 === 0) {
        ctx.fillStyle = shd;
        ctx.fillRect(segX - 4, segY - 3, s*1, s*1);
        ctx.fillRect(segX + 4, segY + 2, s*0.8, s*0.8);
      }
    }

    // ── FINS — side fins on head ──
    const finWave = Math.sin(t * 2.5) * 10;
    ctx.fillStyle = f ? '#fff' : arm;
    // Left fin
    ctx.beginPath();
    ctx.moveTo(sx + 5, sy + 25);
    ctx.lineTo(sx - 40, sy + 15 + finWave);
    ctx.lineTo(sx - 30, sy + 50 + finWave * 0.5);
    ctx.lineTo(sx + 5, sy + 55);
    ctx.fill();
    ctx.fillStyle = f ? '#fff' : hi;
    ctx.beginPath();
    ctx.moveTo(sx + 5, sy + 30);
    ctx.lineTo(sx - 30, sy + 20 + finWave);
    ctx.lineTo(sx + 5, sy + 45);
    ctx.fill();
    // Right fin
    ctx.fillStyle = f ? '#fff' : arm;
    ctx.beginPath();
    ctx.moveTo(sx + headW - 5, sy + 25);
    ctx.lineTo(sx + headW + 40, sy + 15 + finWave);
    ctx.lineTo(sx + headW + 30, sy + 50 + finWave * 0.5);
    ctx.lineTo(sx + headW - 5, sy + 55);
    ctx.fill();
    ctx.fillStyle = f ? '#fff' : hi;
    ctx.beginPath();
    ctx.moveTo(sx + headW - 5, sy + 30);
    ctx.lineTo(sx + headW + 30, sy + 20 + finWave);
    ctx.lineTo(sx + headW - 5, sy + 45);
    ctx.fill();

    // ── HEAD — Moltling-style blob, elongated ──
    const headShape = [
      "00011111111000",
      "00111111111100",
      "01111111111110",
      "11111111111111",
      "11111111111111",
      "11111111111111",
      "11111111111111",
      "11111111111111",
      "01111111111110",
      "00111111111100",
      "00011111111000",
    ];
    headShape.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        if (row[rx] === '1') {
          ctx.fillStyle = ry <= 3 ? hi : ry >= 8 ? shd : mid;
          ctx.fillRect(sx + rx * s * 1.7 + 2, sy + ry * s * 1.8, s * 1.7 + 0.5, s * 1.8 + 0.5);
        }
      }
    });

    // ── HORNS — curved, serpentine ──
    ctx.fillStyle = f ? '#fff' : (rage ? '#cc33ff' : angry ? '#7788ee' : '#44cccc');
    ctx.fillRect(sx + 20, sy - s*5, s*2.5, s*6);
    ctx.fillRect(sx + 15, sy - s*6, s*2, s*3);
    ctx.fillRect(sx + headW - 35, sy - s*5, s*2.5, s*6);
    ctx.fillRect(sx + headW - 28, sy - s*6, s*2, s*3);

    // ── EYES — glowing, serpentine slits ──
    const eyeColor = rage ? '#ff00ff' : angry ? '#6688ff' : '#44ffdd';
    // Left eye
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx + 20, sy + 22, s*5, s*4);
    ctx.fillStyle = f ? '#fff' : eyeColor;
    ctx.fillRect(sx + 22, sy + 24, s*4, s*3);
    ctx.fillStyle = '#000';
    ctx.fillRect(sx + 26, sy + 25, s*1.5, s*2.5); // vertical slit pupil
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx + 22, sy + 22, s*1.2, s*1.2);
    // Right eye
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx + headW - 50, sy + 22, s*5, s*4);
    ctx.fillStyle = f ? '#fff' : eyeColor;
    ctx.fillRect(sx + headW - 48, sy + 24, s*4, s*3);
    ctx.fillStyle = '#000';
    ctx.fillRect(sx + headW - 42, sy + 25, s*1.5, s*2.5); // vertical slit pupil
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx + headW - 48, sy + 22, s*1.2, s*1.2);

    // ── BROW ──
    ctx.fillStyle = f ? '#fff' : shd;
    ctx.fillRect(sx + 16, sy + 19, s*6, s*1.2);
    ctx.fillRect(sx + headW - 54, sy + 19, s*6, s*1.2);

    // ── MOUTH — with fangs ──
    const mOpen = (b.mouthOpen || 0) * 25;
    ctx.fillStyle = '#0a0818';
    ctx.fillRect(sx + 25, sy + headH - 50, headW - 50, 12 + mOpen);
    // Fangs — prominent
    ctx.fillStyle = '#eee';
    ctx.fillRect(sx + 30, sy + headH - 50, s*2, s*4);
    ctx.fillRect(sx + headW - 42, sy + headH - 50, s*2, s*4);
    // Smaller teeth
    for (let i = 1; i < 5; i++) {
      ctx.fillRect(sx + 30 + i * ((headW - 72) / 5), sy + headH - 50, s*1.2, s*2.5);
    }
    if (mOpen > 5) {
      ctx.fillRect(sx + 30, sy + headH - 50 + mOpen + 2, s*2, s*3);
      ctx.fillRect(sx + headW - 42, sy + headH - 50 + mOpen + 2, s*2, s*3);
    }

    // ── BLUSH ──
    if (!f) {
      ctx.fillStyle = 'rgba(150,180,255,0.2)';
      ctx.beginPath(); ctx.arc(sx + 14, sy + 42, 7, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + headW - 14, sy + 42, 7, 0, Math.PI*2); ctx.fill();
    }

    // ── RAGE AURA ──
    if (angry && !f) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4);
      ctx.fillStyle = glow + (0.06*pulse).toFixed(3) + ')';
      ctx.fillRect(sx - 40, sy - 20, headW + 80, headH + 40);
    }

    ctx.restore();

    // ── RED ALERT FLASH ──
    if (b._redFlash > 0) {
      ctx.fillStyle = `rgba(100,0,255,${(b._redFlash * 0.3).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
      b._redFlash = Math.max(0, b._redFlash - 0.02);
    }

    // ── BOSS TITLE CARD ──
    if (b.introState === 'title') {
      const ta = Math.min(1, b.introTimer * 1.5);
      ctx.fillStyle = `rgba(0,0,0,${(0.6*ta).toFixed(2)})`;
      ctx.fillRect(0, H*0.3, W, 130);
      ctx.fillStyle = `rgba(68,170,255,${(0.8*ta).toFixed(2)})`;
      ctx.fillRect(0, H*0.3, W, 3); ctx.fillRect(0, H*0.3+127, W, 3);
      ctx.font = 'bold 16px "Press Start 2P", monospace';
      ctx.fillStyle = `rgba(68,200,255,${ta.toFixed(2)})`;
      ctx.textAlign = 'center';
      ctx.fillText('⚠️  BOSS  ⚠️', W/2, H*0.3+35);
      ctx.font = 'bold 28px "Press Start 2P", monospace';
      ctx.fillStyle = `rgba(255,255,255,${ta.toFixed(2)})`;
      ctx.fillText('RIVER SERPENT', W/2, H*0.3+80);
      ctx.font = '11px "Press Start 2P", monospace';
      ctx.fillStyle = `rgba(68,200,220,${(ta*0.8).toFixed(2)})`;
      ctx.fillText('ANCIENT DEPTHS', W/2, H*0.3+110);
      ctx.textAlign = 'left';
    }

    // ── HP BAR ──
    const sbarW = 400, sbarX = W/2 - 200, sbarY = 20;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(sbarX - 4, sbarY - 4, sbarW + 8, 22);
    const shpFrac = Math.max(0, b.hp / b.maxHp);
    const shpCol = shpFrac > 0.5 ? '#44ddff' : shpFrac > 0.2 ? '#aa66ff' : '#ff3388';
    ctx.fillStyle = shpCol;
    ctx.fillRect(sbarX, sbarY, sbarW * shpFrac, 14);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1; ctx.strokeRect(sbarX, sbarY, sbarW, 14);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    const slabel = rage ? '💀 RIVER SERPENT [DESPERATE]' : angry ? '⚡ RIVER SERPENT [ENRAGED]' : '🐍 RIVER SERPENT';
    ctx.fillText(slabel, W/2, sbarY - 6);
    ctx.textAlign = 'left';
    return;
  }

  // ═══ JUNGLE BORER (Level 1) ═══
  const holeScreenX = b.holeX - game.cameraX;
  const headW = 140, headH = 140;
  const hi = f?'#fff': rage?'#ff6644': angry?'#ddaa44':'#66dd88';
  const mid = f?'#fff': rage?'#dd4422': angry?'#bb8833':'#44bb66';
  const shd = f?'#fff': rage?'#aa2200': angry?'#886622':'#228844';
  const arm = f?'#fff': rage?'#cc3311': angry?'#aa7722':'#33aa55';
  const glow = rage?'rgba(255,50,0,':'rgba(0,255,100,';

  // Clip to emergence during intro
  const emerge = b.emergeProgress != null ? b.emergeProgress : 1;
  if (emerge < 0.05) return;
  ctx.save();
  if (emerge < 1) {
    const clipH = (GROUND_Y - sy) * emerge;
    ctx.beginPath(); ctx.rect(0, GROUND_Y - clipH - 20, W, clipH + 40); ctx.clip();
  }

  // ── Soft glow under boss ──
  ctx.save(); ctx.globalAlpha = 0.12;
  ctx.fillStyle = mid;
  ctx.beginPath(); ctx.ellipse(sx + headW/2, sy + headH + 10, headW*0.6, 8, 0, 0, Math.PI*2); ctx.fill();
  ctx.restore();

  // ── DIRT HOLE — clean, in the ground ──
  ctx.fillStyle = '#0a0804';
  ctx.fillRect(holeScreenX - 10, GROUND_Y - 8, 160, 24);
  ctx.fillStyle = '#1a1008';
  ctx.fillRect(holeScreenX - 5, GROUND_Y - 4, 150, 16);
  ctx.fillStyle = '#3a2a14';
  ctx.fillRect(holeScreenX - 18, GROUND_Y - 12, 16, 10);
  ctx.fillRect(holeScreenX + 140, GROUND_Y - 10, 14, 8);

  // ── BODY SEGMENTS — Moltling-style blobs curving from hole to head ──
  const segCount = 10;
  for (let i = segCount; i >= 1; i--) {
    const frac = i / segCount;
    const segX = sx + headW/2 + frac * (holeScreenX + 60 - sx - headW/2);
    const segY = sy + headH * 0.8 + frac * (GROUND_Y - 30 - sy - headH * 0.8) + Math.sin(b.segmentWave + i * 0.6) * (6 + frac * 5);
    const segR = (1 - frac * 0.5) * 32;
    ctx.fillStyle = f ? '#fff' : (frac < 0.3 ? hi : frac < 0.7 ? mid : shd);
    ctx.beginPath(); ctx.arc(segX, segY, segR, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = f ? '#fff' : hi;
    ctx.beginPath(); ctx.arc(segX - segR*0.2, segY - segR*0.3, segR*0.5, 0, Math.PI*2); ctx.fill();
    if (!f && i % 2 === 0) {
      ctx.fillStyle = shd;
      ctx.fillRect(segX - 3, segY - 2, s*0.8, s*0.8);
      ctx.fillRect(segX + 5, segY + 3, s*0.6, s*0.6);
    }
  }

  // ── LOBSTER CLAWS ──
  const clawAnim = Math.sin(t * (rage ? 3 : 1.5)) * 12;
  ctx.fillStyle = f ? '#fff' : arm;
  ctx.fillRect(sx - 40, sy + 40 + clawAnim, s*5, s*3);
  ctx.fillStyle = f ? '#fff' : hi;
  ctx.fillRect(sx - 60, sy + 30 + clawAnim, s*5, s*2.5);
  ctx.fillRect(sx - 55, sy + 25 + clawAnim, s*3, s*2);
  ctx.fillRect(sx - 58, sy + 48 + clawAnim, s*5, s*2.5);
  ctx.fillRect(sx - 53, sy + 55 + clawAnim, s*3, s*2);
  ctx.fillStyle = '#1a0a04';
  ctx.fillRect(sx - 52, sy + 38 + clawAnim, s*4, s*2);
  ctx.fillStyle = f ? '#fff' : arm;
  ctx.fillRect(sx + headW + 10, sy + 50 - clawAnim, s*5, s*3);
  ctx.fillStyle = f ? '#fff' : hi;
  ctx.fillRect(sx + headW + 28, sy + 40 - clawAnim, s*5, s*2.5);
  ctx.fillRect(sx + headW + 32, sy + 35 - clawAnim, s*3, s*2);
  ctx.fillRect(sx + headW + 26, sy + 58 - clawAnim, s*5, s*2.5);
  ctx.fillRect(sx + headW + 30, sy + 65 - clawAnim, s*3, s*2);
  ctx.fillStyle = '#1a0a04';
  ctx.fillRect(sx + headW + 32, sy + 48 - clawAnim, s*4, s*2);

  // ── HEAD ──
  const headShape = [
    "00011111111000",
    "00111111111100",
    "01111111111110",
    "11111111111111",
    "11111111111111",
    "11111111111111",
    "11111111111111",
    "11111111111111",
    "11111111111111",
    "01111111111110",
    "00111111111100",
    "00011111111000",
  ];
  headShape.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      if (row[rx] === '1') {
        ctx.fillStyle = ry <= 3 ? hi : ry >= 9 ? shd : mid;
        ctx.fillRect(sx + rx * s * 1.7 + 2, sy + ry * s * 2, s * 1.7 + 0.5, s * 2 + 0.5);
      }
    }
  });

  // ── ANTENNAE ──
  ctx.fillStyle = f ? '#fff' : arm;
  ctx.fillRect(sx + 25, sy - s*5, s*2, s*6);
  ctx.fillRect(sx + headW - 40, sy - s*6, s*2, s*7);
  ctx.fillStyle = f ? '#fff' : hi;
  ctx.fillRect(sx + 23, sy - s*6, s*2.5, s*2);
  ctx.fillRect(sx + headW - 42, sy - s*7, s*2.5, s*2);

  // ── EYES ──
  const eyeColor = rage ? '#ff0000' : angry ? '#ff6600' : '#ffcc00';
  ctx.fillStyle = '#fff';
  ctx.fillRect(sx + 22, sy + 35, s*5, s*5);
  ctx.fillStyle = f ? '#fff' : eyeColor;
  ctx.fillRect(sx + 24, sy + 38, s*4, s*4);
  ctx.fillStyle = '#000';
  ctx.fillRect(sx + 26, sy + 41, s*2.5, s*3);
  ctx.fillStyle = '#fff';
  ctx.fillRect(sx + 24, sy + 37, s*1.5, s*1.5);
  ctx.fillStyle = '#fff';
  ctx.fillRect(sx + headW - 52, sy + 35, s*5, s*5);
  ctx.fillStyle = f ? '#fff' : eyeColor;
  ctx.fillRect(sx + headW - 50, sy + 38, s*4, s*4);
  ctx.fillStyle = '#000';
  ctx.fillRect(sx + headW - 48, sy + 41, s*2.5, s*3);
  ctx.fillStyle = '#fff';
  ctx.fillRect(sx + headW - 50, sy + 37, s*1.5, s*1.5);

  // ── BROW ──
  ctx.fillStyle = f ? '#fff' : shd;
  ctx.fillRect(sx + 18, sy + 32, s*6, s*1.2);
  ctx.fillRect(sx + headW - 56, sy + 32, s*6, s*1.2);

  // ── MOUTH ──
  const mOpen = (b.mouthOpen || 0) * 30;
  ctx.fillStyle = '#1a0808';
  ctx.fillRect(sx + 30, sy + headH - 50, headW - 60, 14 + mOpen);
  ctx.fillStyle = '#eee';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(sx + 35 + i * (headW - 70) / 6, sy + headH - 50, s*1.5, s*2.5);
  }
  if (mOpen > 5) {
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(sx + 35 + i * (headW - 70) / 6, sy + headH - 50 + mOpen + 4, s*1.5, s*2.5);
    }
  }

  // ── BLUSH ──
  if (!f) {
    ctx.fillStyle = 'rgba(255,150,150,0.25)';
    ctx.beginPath(); ctx.arc(sx + 16, sy + 65, 8, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + headW - 16, sy + 65, 8, 0, Math.PI*2); ctx.fill();
  }

  // ── RAGE AURA ──
  if (angry && !f) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    ctx.fillStyle = glow + (0.06*pulse).toFixed(3) + ')';
    ctx.fillRect(sx - 40, sy - 20, headW + 80, headH + 40);
  }

  ctx.restore();

  // ── RED ALERT FLASH ──
  if (b._redFlash > 0) {
    ctx.fillStyle = `rgba(255,0,0,${(b._redFlash * 0.3).toFixed(2)})`;
    ctx.fillRect(0, 0, W, H);
    b._redFlash = Math.max(0, b._redFlash - 0.02);
  }

  // ── BOSS TITLE CARD ──
  if (b.introState === 'title') {
    const ta = Math.min(1, b.introTimer * 1.5);
    ctx.fillStyle = `rgba(0,0,0,${(0.6*ta).toFixed(2)})`;
    ctx.fillRect(0, H*0.3, W, 130);
    ctx.fillStyle = `rgba(255,68,102,${(0.8*ta).toFixed(2)})`;
    ctx.fillRect(0, H*0.3, W, 3); ctx.fillRect(0, H*0.3+127, W, 3);
    ctx.font = 'bold 16px "Press Start 2P", monospace';
    ctx.fillStyle = `rgba(255,68,68,${ta.toFixed(2)})`;
    ctx.textAlign = 'center';
    ctx.fillText('⚠️  BOSS  ⚠️', W/2, H*0.3+35);
    ctx.font = 'bold 28px "Press Start 2P", monospace';
    ctx.fillStyle = `rgba(255,255,255,${ta.toFixed(2)})`;
    ctx.fillText('JUNGLE BORER', W/2, H*0.3+80);
    ctx.font = '11px "Press Start 2P", monospace';
    ctx.fillStyle = `rgba(255,170,68,${(ta*0.8).toFixed(2)})`;
    ctx.fillText('TERROR FROM BELOW', W/2, H*0.3+110);
    ctx.textAlign = 'left';
  }

  // ── HP BAR ──
  const barW = 400, barX = W/2 - 200, barY = 20;
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.fillRect(barX - 4, barY - 4, barW + 8, 22);
  const hpFrac = Math.max(0, b.hp / b.maxHp);
  const hpCol = hpFrac > 0.5 ? '#44ff44' : hpFrac > 0.2 ? '#ffaa00' : '#ff3333';
  ctx.fillStyle = hpCol;
  ctx.fillRect(barX, barY, barW * hpFrac, 14);
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1; ctx.strokeRect(barX, barY, barW, 14);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  const label = rage ? '💀 JUNGLE BORER [DESPERATE]' : angry ? '⚡ JUNGLE BORER [ENRAGED]' : '🐛 JUNGLE BORER';
  ctx.fillText(label, W/2, barY - 6);
  ctx.textAlign = 'left';
}
function boxHit(ax,ay,aw,ah,bx,by,bw,bh) { return ax<bx+bw&&ax+aw>bx&&ay<by+bh&&ay+ah>by; }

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
  // No spawn cap — enemies keep coming until player hits kill target
  game.enemiesSpawned++;
  const roll = Math.random();
  // Enemy mix ramps up — last 10 kills before boss are tougher
  const killsLeft = game.killTarget - game.kills;
  let type;
  if (killsLeft <= 10) {
    // Intense phase — more heavies and soldiers
    type = roll<0.15?'runner': roll<0.45?'soldier': roll<0.65?'flyer':'heavy';
  } else {
    type = roll<0.35?'runner': roll<0.6?'soldier': roll<0.8?'flyer':'heavy';
  }
  // 65% right, 20% left (behind), 15% above (flyers)
  let sx;
  const spawnRoll = Math.random();
  if (spawnRoll < 0.1 && game.cameraX > 400) {
    sx = game.cameraX - 30; // 10% from behind — occasional surprise
  } else {
    sx = game.cameraX + W + 30 + Math.random() * 100; // 90% from ahead
  }
  if (spawnRoll > 0.9) type = 'flyer'; // 10% forced flyer for aerial variety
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
    // Spawn on player's tier (50%) or random tier (50%) — enemies feel relevant
    const G2 = Math.floor(GROUND_Y / T);
    const playerRow = Math.floor((player.y + PH) / T);
    const playerTier = playerRow >= G2 - 1 ? 0 : playerRow >= G2 - 5 ? 1 : 2; // 0=ground,1=tier2,2=tier3
    const tierRoll2 = Math.random();
    let spawnTier;
    if (tierRoll2 < 0.5) {
      spawnTier = playerTier; // 50% same tier as player
    } else if (tierRoll2 < 0.75) {
      spawnTier = 0; // 25% ground
    } else if (tierRoll2 < 0.9) {
      spawnTier = 1; // 15% tier 2
    } else {
      spawnTier = 2; // 10% tier 3
    }
    const tierRows = [G2, G2 - 3, G2 - 7];
    sy = tierRows[spawnTier] * T - eh;
  }
  const speed = type==='runner'?110+Math.random()*40: type==='heavy'?30+Math.random()*15: 50+Math.random()*25;
  // Enemies from left move RIGHT toward player, from right move LEFT
  const spawnDir = sx < player.x ? 1 : -1;
  enemies.push({ x:sx, y:sy, w:ew, h:eh, vx:spawnDir * speed, vy:0, type,
    hp: type==='heavy'?7: type==='soldier'?2:1,
    maxHp: type==='heavy'?7: type==='soldier'?2:1,
    shootTimer: 1+Math.random()*2,
    alive:true, flash:0, anim:Math.random()*10 });
}
function maybeDropPickup(x, y) {
  // Higher drop rate on upper tiers — reward climbing
  const tierBonus = y < (GROUND_Y - 100) ? 0.15 : y < (GROUND_Y - 50) ? 0.08 : 0;
  const dropChance = 0.18 + tierBonus;
  if (Math.random() > dropChance) return;
  const r = Math.random();
  // Upper tiers have better loot (more laser/life)
  const isHigh = y < (GROUND_Y - 100);
  const type = isHigh
    ? (r<0.20?'laser': r<0.38?'life': r<0.58?'spread': r<0.78?'rapid':'shield')
    : (r<0.25?'spread': r<0.50?'rapid': r<0.70?'laser': r<0.85?'life':'shield');
  pickups.push({ x, y, type, w:18, h:18, life:15 });
}

// ════════════════════════════════════════════════
//  UPDATE
// ════════════════════════════════════════════════
function update(dt) {
  if (game.shakeTimer > 0) game.shakeTimer -= dt;
  if (game.waveAnnounce && game.waveAnnounce.timer > 0) game.waveAnnounce.timer -= dt;
  if (game.state === 'dead') { game.deathTimer -= dt; if (game.deathTimer<=0) respawn(); updateParticles(dt); return; }
  if (game.state === 'continue') {
    game.continueTimer -= dt;
    if (game.continueTimer <= 0) { declineContinue(); }
    updateParticles(dt);
    return;
  }
  if (game.state !== 'playing') return;

  if (game.invincibleTimer > 0) game.invincibleTimer -= dt;
  if (game.shieldTimer > 0) { game.shieldTimer -= dt; if (game.shieldTimer <= 0) { game.shieldTimer = 0; game.shieldHits = 0; } }
  // Combo timer — resets after 2s of no kills
  if (game.comboTimer > 0) { game.comboTimer -= dt; if (game.comboTimer <= 0) game.combo = 0; }
  // Weapon persists until death or new pickup (no timer revert)
  if (player.muzzleFlash > 0) player.muzzleFlash -= dt;

  // Input
  const left = keys['ArrowLeft']||keys['KeyA'];
  const right = keys['ArrowRight']||keys['KeyD'];
  const up = keys['ArrowUp']||keys['KeyW'];
  const down = keys['ArrowDown']||keys['KeyS'];
  const jump = keys['Space']||keys['KeyZ']||keys['ArrowUp']||keys['KeyW'];
  const shoot = mouseDown||keys['KeyX'];
  const run = keys['ShiftLeft']||keys['ShiftRight'];

  const moveSpeed = run ? CONFIG.playerRunSpeed : CONFIG.playerSpeed;
  player.vx = 0;
  if (left) player.vx = -moveSpeed;
  if (right) player.vx = moveSpeed;
  if (player.vx !== 0) player.legFrame += dt * 12;

  // Aim
  const pcx = player.x - game.cameraX + PW/2;
  const pcy = player.y + PH * 0.35;
  player.aimAngle = Math.atan2(mouseY - pcy, mouseX - pcx);
  player.facingRight = Math.cos(player.aimAngle) >= 0;

  // Vine climbing
  // Check vine at multiple points for forgiving grab zone
  const onVineNow = isVine(player.x + PW/2, player.y + PH/2) || isVine(player.x + PW*0.3, player.y + PH/2) || isVine(player.x + PW*0.7, player.y + PH/2);
  if (onVineNow && (up || down)) {
    player.onVine = true;
    player.vy = 0;
    if (up) player.y = Math.max(0, player.y - 120 * dt);
    if (down) player.y += 120 * dt;
  } else if (!onVineNow) {
    player.onVine = false;
  }

  // Drop through platforms: press Down alone on a platform
  if (dropThroughTimer > 0) dropThroughTimer -= dt;
  if (down && player.onGround && !jump) {
    const checkY = player.y + PH + 2;
    const onPlatform = isPlatform(player.x + PW*0.3, checkY) || isPlatform(player.x + PW*0.7, checkY);
    if (onPlatform) {
      dropThroughTimer = 0.25;
      player.y += 6;
      player.onGround = false;
    }
  }
  if (jump && (player.onGround || player.onVine)) {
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

  // Camera — locked during boss intro
  if (!game.bossIntro) {
    if (boss && !boss.defeated && boss.introState === 'fight') {
      // During boss fight — camera stays locked to boss area, player can move within it
      const bossCam = Math.max(0, Math.min(boss.baseX - W * 0.4, level.width - W));
      game.cameraX += (bossCam - game.cameraX) * 3 * dt;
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
      for (let a = -0.2; a <= 0.201; a += 0.2) { // 3 bullets: -0.2, 0, 0.2
        const c = Math.cos(player.aimAngle+a), s = Math.sin(player.aimAngle+a);
        bullets.push({ x:bx, y:by, vx:c*CONFIG.bulletSpeed, vy:s*CONFIG.bulletSpeed, w:5, h:3, enemy:false, life:1.5, type:'spread' });
      }
      sfxSpread();
    } else if (player.weapon === 'laser') {
      bullets.push({ x:bx, y:by, vx:cos*CONFIG.bulletSpeed*1.5, vy:sin*CONFIG.bulletSpeed*1.5, w:16, h:2, enemy:false, life:1.2, type:'laser', dmg:2 });
      sfxLaser();
    } else if (player.weapon === 'rapid') {
      const sp = (Math.random()-0.5)*0.08;
      bullets.push({ x:bx, y:by, vx:Math.cos(player.aimAngle+sp)*CONFIG.bulletSpeed*1.2, vy:Math.sin(player.aimAngle+sp)*CONFIG.bulletSpeed*1.2, w:4, h:3, enemy:false, life:1.2, type:'rapid' });
      sfxShoot();
    } else {
      bullets.push({ x:bx, y:by, vx:cos*CONFIG.bulletSpeed, vy:sin*CONFIG.bulletSpeed, w:5, h:3, enemy:false, life:1.5, type:'normal' });
      sfxShoot();
    }
    // Muzzle sparks
    if (particles.length < 120) for (let i = 0; i < 3; i++) particles.push({ x:bx, y:by, vx:cos*(80+Math.random()*60)+(Math.random()-0.5)*30, vy:sin*(80+Math.random()*60)+(Math.random()-0.5)*30, life:0.04+Math.random()*0.06, maxLife:0.08, color:'#ffff44', size:1+Math.random()*2 });

    // Send bullets to co-op partner (skip filter in single player)
    if (getMP()?.active) {
      const firedBullets = bullets.filter(b => !b.enemy && !b.remote && b.life > 1.4);
      if (firedBullets.length > 0) sendBullets(firedBullets);
    }
  }

  // Spawn enemies — smart: maintain minimum on screen, spawn near player tier
  game.spawnTimer -= dt;
  let aliveEnemies = 0;
  for (const e of enemies) if (e.alive) aliveEnemies++;
  const minEnemies = 4; // never fewer than 4 on screen
  const maxEnemies = 15; // room for more action
  if (!game._bossTriggered && !boss) {
    // Force spawn if too few enemies alive
    if (aliveEnemies < minEnemies && game.spawnTimer > 0.3) game.spawnTimer = 0.3;
    // Normal spawn timer
    if (game.spawnTimer <= 0 && aliveEnemies < maxEnemies) {
      spawnEnemy();
      game.spawnTimer = game.spawnInterval + (Math.random() - 0.5) * 0.4;
    }
  }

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
        e.shootTimer = 1.2 + Math.random()*0.6;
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

      // Detect pits — check 2 tiles ahead, always reverse (no jumping into pits)
      if (yr.onGround && e.vx !== 0) {
        const ahead1 = e.vx > 0 ? e.x + e.w + T : e.x - T;
        const ahead2 = e.vx > 0 ? e.x + e.w + T*2 : e.x - T*2;
        const ground1 = isSolidOrPlatform(ahead1, e.y + e.h + 4);
        const ground2 = isSolidOrPlatform(ahead2, e.y + e.h + 4);
        if (!ground1 || !ground2) {
          e.vx = -e.vx; // reverse immediately — don't fall in
          e.x += e.vx * 0.05; // nudge away from edge
        }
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
      const shootRange = 450;
      const shootCooldown = e.type==='soldier'? 0.5+Math.random()*0.3 : e.type==='runner'? 0.7+Math.random()*0.3 : 0.9+Math.random()*0.3;
      if (e.shootTimer <= 0 && distToPlayer < shootRange) {
        e.shootTimer = shootCooldown;
        const dx = player.x-e.x, dy = player.y-e.y, len = Math.sqrt(dx*dx+dy*dy)||1;
        const bspd = e.type==='heavy'? 140 : 180;
        bullets.push({ x:e.x+e.w/2, y:e.y+e.h/3, vx:(dx/len)*bspd, vy:(dy/len)*bspd, w:5, h:5, enemy:true, life:3, type:'enemy' });
      }
    }
    // Kill enemies way off screen
    if (e.x < game.cameraX - 300 || e.x > game.cameraX + W + 300) e.alive = false;
    if (e.y > H + 80) e.alive = false; // fell into pit
    // Despawn stale enemies — only if VERY far AND been stuck for a long time
    if (!e._staleTimer) e._staleTimer = 0;
    if (distToPlayer > 1200) { e._staleTimer += dt; if (e._staleTimer > 15) e.alive = false; }
    else { e._staleTimer = 0; }
    // Ground clamp — find ground BELOW the enemy (not above)
    if (e.type !== 'flyer' && !e._onGround && e.vy > 0) {
      // Only clamp when falling — don't pull enemies off platforms
      const col = Math.floor((e.x + e.w/2) / T);
      if (col >= 0 && col < level.cols) {
        const feetRow = Math.floor((e.y + e.h) / T);
        for (let r = Math.max(0, feetRow - 1); r < level.rows; r++) {
          const tile = level.grid[r]?.[col];
          if (tile && tile !== 0 && tile !== 8 && tile !== 9) {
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
          game.combo++; game.comboTimer = 2.0;
          const basePts = e._isElite ? 1000 : e.type==='heavy'?400: e.type==='soldier'?200: e.type==='flyer'?150:100;
          const multi = Math.min(game.combo, 10); // cap at 10x
          const pts = basePts * multi;
          game.score += pts; sfxKill(); screenShake(3, 0.15);
          spawnBurst(e.x+e.w/2, e.y+e.h/2, 15, ['#ff4444','#ff8800','#ffff00','#fff']);
          const comboText = multi > 1 ? `+${pts} x${multi}!` : `+${pts}`;
          const comboColor = multi >= 5 ? '#ff44ff' : multi >= 3 ? '#ffff44' : '#44ff88';
          spawnDmgNum(e.x+e.w/2, e.y, comboText, comboColor);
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
        t.hp -= dmg; if (b.type !== 'laser') b.life = 0; sfxHit();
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
      else if (p.type === 'shield') { game.shieldTimer = 10; game.shieldHits = 3; spawnDmgNum(p.x,p.y,'🛡️ SHIELD','#44ccff'); }
      else { player.weapon = p.type; spawnDmgNum(p.x,p.y,p.type.toUpperCase(),'#44ffff'); }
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
    // Bullet → boss — laser only hits once per pass (no multi-frame exploit)
    for (const b of bullets) {
      if (b.enemy) continue;
      if (b._hitBoss) continue; // laser already hit this boss
      if (boxHit(b.x-b.w/2, b.y-b.h/2, b.w, b.h, boss.x, boss.y, boss.w, boss.h)) {
        const dmg = b.dmg || 1;
        if (b.type === 'laser') { b._hitBoss = true; } // mark, don't destroy — still pierces enemies
        else { b.life = 0; }
        hitBoss(dmg, b.x, b.y);
        break;
      }
    }
  }

  // Elites — scale per level: 1 easy, 2 medium, 3 hard, 4 harder, 5 brutal
  // Spawn elites at evenly spaced kill milestones
  if (!game._elitesSpawned) game._elitesSpawned = 0;
  const currentLvl = ((game.wave - 1) % 5) + 1;
  const totalElites = Math.min(currentLvl, 5); // 1-5 elites per level
  const eliteInterval = Math.floor(game.killTarget / (totalElites + 1));
  const nextEliteAt = (game._elitesSpawned + 1) * eliteInterval;
  
  if (game._elitesSpawned < totalElites && game.kills >= nextEliteAt && !game._bossTriggered) {
    game._elitesSpawned++;
    const eliteNum = game._elitesSpawned;
    setStatus(`⚠️ ELITE ${eliteNum}/${totalElites} INCOMING! ⚠️`);
    screenShake(6, 0.5);
    playSFX('bossWarn');
    game._eliteFlash = 0.4;
    
    // Scale elite difficulty per level
    const eliteHp = 15 + currentLvl * 5 + game.wave * 2; // L1:20, L2:25, L3:30, L4:35, L5:40 base
    const eliteSpeed = 40 + currentLvl * 8; // faster each level
    const eliteShootRate = Math.max(0.2, 0.5 - currentLvl * 0.05); // shoots faster
    const eliteSize = 60 + currentLvl * 4; // slightly bigger each level
    
    const eliteX = game.cameraX + W + 30;
    const groundAt = findGroundY(eliteX);
    const eliteY = groundAt - eliteSize - 4;
    enemies.push({
      x: eliteX, y: eliteY, w: eliteSize, h: eliteSize + 10,
      vx: -eliteSpeed, vy: 0, type: 'heavy',
      hp: eliteHp, maxHp: eliteHp,
      shootTimer: eliteShootRate,
      alive: true, flash: 0, anim: 0,
      _isElite: true,
    });
  }
  // Elite flash effect
  if (game._eliteFlash > 0) { game._eliteFlash -= dt; }

  // Wave clear: kill all enemies → spawn boss → kill boss → clear
  // Boss triggers when player has KILLED enough — with dramatic pause
  if (game.kills >= game.killTarget && !boss && !game._bossTriggered) {
    if (!game._bossWarning) {
      // Start warning phase — clear enemies, dramatic pause
      game._bossWarning = true;
      game._bossWarningTimer = 2.5;
      enemies.forEach(e => e.alive = false); // clear the field
      stopMusic();
      setStatus('');
      screenShake(3, 0.3);
    }
    if (game._bossWarning && !game._bossTriggered) {
      game._bossWarningTimer -= dt;
      if (game._bossWarningTimer <= 0) {
        game._bossTriggered = true;
        spawnBoss();
      }
    }
  }
  // Boss defeated triggers waveClear via hitBoss setTimeout
}

function updateParticles(dt) {
  for (const p of particles) { p.x += p.vx*dt; p.y += p.vy*dt; p.vy += 180*dt; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
}

// ════════════════════════════════════════════════
//  RENDER
// ════════════════════════════════════════════════
function render() {
  // Fill background BEFORE shake so edges don't flash — use jungle green instead of black
  ctx.fillStyle = '#0a1a08';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (game.shakeTimer > 0) {
    const s = game.shakeIntensity * (game.shakeTimer / 0.4);
    ctx.translate(Math.round((Math.random()-0.5)*s*2), Math.round((Math.random()-0.5)*s*2));
  }

  // ── Sky (cached per level) ──
  if (!render._skyCache || render._skyLvl !== level.lvl) {
    render._skyLvl = level.lvl;
    const skies = { 1:['#040410','#0a0820','#120e30','#1a1440'], 2:['#0a0404','#180808','#201010','#2a1208'], 3:['#040810','#081418','#0c1c24','#102830'], 4:['#080608','#100c10','#1a1418','#241c22'], 5:['#100400','#1a0800','#241004','#301808'] };
    const sky = skies[level.lvl] || skies[1];
    render._skyCache = ctx.createLinearGradient(0, 0, 0, H);
    render._skyCache.addColorStop(0, sky[0]); render._skyCache.addColorStop(0.35, sky[1]);
    render._skyCache.addColorStop(0.65, sky[2]); render._skyCache.addColorStop(1, sky[3]);
  }
  ctx.fillStyle = render._skyCache;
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

  // ── Jungle foreground decoration (behind tiles, in front of bg) ──
  // Trees at fixed intervals — pixel art, parallax-free
  const G = Math.floor(GROUND_Y / T);
  for (const treeX of [80, 250, 420, 600, 780]) {
    const tx = treeX * T * 0.3 - game.cameraX * 0.95; // slight parallax offset
    if (tx < -100 || tx > W + 100) continue;
    const groundY = G * T;
    // Trunk
    ctx.fillStyle = '#1a2a08';
    ctx.fillRect(tx + 8, groundY - 120, 12, 120);
    ctx.fillStyle = '#223310';
    ctx.fillRect(tx + 10, groundY - 120, 8, 120);
    // Canopy — layered circles as rects (no arcs)
    ctx.fillStyle = 'rgba(20,60,15,0.6)';
    ctx.fillRect(tx - 25, groundY - 160, 80, 50);
    ctx.fillStyle = 'rgba(25,70,18,0.5)';
    ctx.fillRect(tx - 18, groundY - 180, 65, 40);
    ctx.fillStyle = 'rgba(30,80,20,0.4)';
    ctx.fillRect(tx - 10, groundY - 190, 50, 30);
  }
  // Bushes/plants at ground level — small, scattered
  for (const bushX of [40, 130, 200, 320, 480, 550, 700, 850]) {
    const bx = bushX * T * 0.5 - game.cameraX;
    if (bx < -30 || bx > W + 30) continue;
    const groundY = G * T;
    ctx.fillStyle = 'rgba(25,70,20,0.5)';
    ctx.fillRect(bx, groundY - 12, 18, 12);
    ctx.fillRect(bx + 6, groundY - 18, 12, 8);
    ctx.fillStyle = 'rgba(35,90,25,0.4)';
    ctx.fillRect(bx + 3, groundY - 15, 12, 8);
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

  // ── Tiles (culled by visible column + row range) ──
  const startCol = Math.max(0, Math.floor(game.cameraX / T) - 1);
  const endCol = Math.min(level.cols, Math.ceil((game.cameraX + W) / T) + 1);
  const startRow = Math.max(0, Math.floor(0 / T));  // top of screen = row 0
  const endRow = Math.min(level.rows, Math.ceil(H / T) + 1);
  for (let r = startRow; r < endRow; r++) {
    const row = level.grid[r];
    for (let c = startCol; c < endCol; c++) {
      if (row[c] === TILE_EMPTY) continue;
      drawTile(row[c], c * T - game.cameraX, r * T, r, c);
    }
  }

  // ── Vine glow trail when climbing — only near player, fades with distance ──
  if (player.onVine) {
    const vineCol = Math.floor((player.x + PW/2) / T);
    const playerRow = Math.floor((player.y + PH/2) / T);
    const glowT = performance.now() / 1000;
    const trailLen = 5; // glow extends 5 tiles above and below
    for (let r = playerRow - trailLen; r <= playerRow + trailLen; r++) {
      if (r < 0 || r >= level.rows) continue;
      if (!level.grid[r] || level.grid[r][vineCol] !== TILE_VINE) continue;
      const dist = Math.abs(r - playerRow);
      const alpha = (0.25 - dist * 0.04) * (0.8 + 0.2 * Math.sin(glowT * 4 + r * 0.5));
      if (alpha <= 0) continue;
      ctx.fillStyle = `rgba(100,255,150,${alpha.toFixed(2)})`;
      ctx.fillRect(vineCol * T - game.cameraX - 3, r * T, T + 6, T);
    }
  }

  // ── Environmental landmarks — distinct structures at key points ──
  const groundY2 = G * T;
  const landmarks = [
    { col: 400, type: 'ruins' },     // stone ruins — halfway marker
    { col: 700, type: 'skull' },     // skull pile — danger ahead
    { col: 830, type: 'gate' },      // boss gate
  ];
  for (const lm of landmarks) {
    const lx = lm.col * T - game.cameraX;
    if (lx < -60 || lx > W + 60) continue;
    if (lm.type === 'ruins') {
      // Large crumbling pillars with neon moss — halfway marker
      ctx.fillStyle = '#3a3a4a'; ctx.fillRect(lx, groundY2 - 120, 24, 120);
      ctx.fillStyle = '#4a4a5a'; ctx.fillRect(lx + 3, groundY2 - 120, 18, 118);
      ctx.fillStyle = '#5a5a6a'; ctx.fillRect(lx - 6, groundY2 - 126, 36, 10);
      ctx.fillStyle = '#3a3a4a'; ctx.fillRect(lx + 3, groundY2 - 134, 10, 14);
      // Neon moss growing on it
      ctx.fillStyle = 'rgba(0,255,200,0.3)'; ctx.fillRect(lx + 1, groundY2 - 60, 6, 30);
      ctx.fillRect(lx + 16, groundY2 - 80, 5, 20);
      // Second pillar
      ctx.fillStyle = '#3a3a4a'; ctx.fillRect(lx + 50, groundY2 - 70, 20, 70);
      ctx.fillStyle = '#4a4a5a'; ctx.fillRect(lx + 53, groundY2 - 70, 14, 68);
      // Rubble between
      ctx.fillStyle = '#4a4a5a';
      ctx.fillRect(lx + 28, groundY2 - 12, 16, 12);
      ctx.fillRect(lx + 36, groundY2 - 20, 10, 8);
    } else if (lm.type === 'skull') {
      // Neon-lit skull pile — danger ahead
      ctx.fillStyle = '#bbb8a8'; ctx.fillRect(lx, groundY2 - 24, 20, 20);
      ctx.fillStyle = '#9a988a'; ctx.fillRect(lx + 3, groundY2 - 21, 14, 14);
      ctx.fillStyle = '#ff2244'; ctx.fillRect(lx + 5, groundY2 - 17, 3, 3);
      ctx.fillRect(lx + 12, groundY2 - 17, 3, 3);
      ctx.fillStyle = '#bbb8a8'; ctx.fillRect(lx + 22, groundY2 - 18, 16, 16);
      ctx.fillStyle = '#ff2244'; ctx.fillRect(lx + 25, groundY2 - 13, 3, 3);
      ctx.fillRect(lx + 32, groundY2 - 13, 3, 3);
      // Eerie glow
      ctx.fillStyle = 'rgba(255,34,68,0.12)'; ctx.fillRect(lx - 6, groundY2 - 30, 50, 36);
    } else if (lm.type === 'gate') {
      // Boss gate — tall neon archway
      ctx.fillStyle = '#2a2a3a'; ctx.fillRect(lx, groundY2 - 140, 16, 140);
      ctx.fillRect(lx + 64, groundY2 - 140, 16, 140);
      ctx.fillStyle = '#3a3a4a'; ctx.fillRect(lx + 3, groundY2 - 140, 10, 138);
      ctx.fillRect(lx + 67, groundY2 - 140, 10, 138);
      // Arch top
      ctx.fillStyle = '#2a2a3a'; ctx.fillRect(lx - 4, groundY2 - 148, 88, 12);
      // Neon red accent
      ctx.fillStyle = '#ff2244'; ctx.fillRect(lx + 24, groundY2 - 146, 32, 6);
      // Glow
      ctx.fillStyle = 'rgba(255,34,68,0.1)'; ctx.fillRect(lx - 8, groundY2 - 154, 96, 24);
      // Side neon strips
      ctx.fillStyle = 'rgba(255,34,68,0.2)';
      ctx.fillRect(lx + 5, groundY2 - 130, 4, 120);
      ctx.fillRect(lx + 71, groundY2 - 130, 4, 120);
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

  // ── Pickups — Contra-style capsules, floating with glow ──
  for (const p of pickups) {
    const sx = p.x - game.cameraX;
    if (sx < -30 || sx > W + 30) continue;
    if (p.life < 3 && Math.sin(performance.now()/80) > 0) continue; // blink when expiring
    const bob = Math.sin(performance.now()/200 + p.x) * 3;
    const spin = performance.now() / 600 + p.x * 0.1;
    const pw = 24, ph = 20;
    const py = p.y + bob;
    const pcx = sx + pw/2;
    // Color per type
    const col = p.type==='spread'?{hi:'#ff66ff',mid:'#cc33cc',shd:'#881188',glow:'rgba(255,68,255,'}:
                p.type==='rapid'?{hi:'#66ffff',mid:'#33cccc',shd:'#118888',glow:'rgba(68,255,255,'}:
                p.type==='laser'?{hi:'#ff6666',mid:'#cc3333',shd:'#881111',glow:'rgba(255,68,68,'}:
                p.type==='shield'?{hi:'#88eeff',mid:'#44aacc',shd:'#226688',glow:'rgba(68,200,255,'}:
                {hi:'#66ff66',mid:'#33cc33',shd:'#118811',glow:'rgba(68,255,68,'};
    // Pulsing glow
    const glowPulse = 0.15 + 0.1 * Math.sin(spin * 2);
    ctx.fillStyle = col.glow + glowPulse.toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(pcx, py + ph/2, pw * 0.8, 0, Math.PI*2); ctx.fill();
    // Capsule body — rounded pill shape
    ctx.fillStyle = col.mid;
    ctx.fillRect(sx + 3, py, pw - 6, ph);
    ctx.fillRect(sx, py + 3, pw, ph - 6);
    ctx.fillRect(sx + 1, py + 1, pw - 2, ph - 2);
    // Highlight — top curve
    ctx.fillStyle = col.hi;
    ctx.fillRect(sx + 4, py + 2, pw - 8, 5);
    ctx.fillRect(sx + 2, py + 3, pw - 4, 3);
    // Shadow — bottom
    ctx.fillStyle = col.shd;
    ctx.fillRect(sx + 4, py + ph - 6, pw - 8, 4);
    // Center stripe — metallic band
    ctx.fillStyle = '#ddd';
    ctx.fillRect(sx + 2, py + ph/2 - 2, pw - 4, 4);
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx + 4, py + ph/2 - 1, pw - 8, 2);
    // Icon — distinct shape per weapon type
    if (p.type === 'life') {
      // Heart shape
      ctx.fillStyle = '#ff3344';
      ctx.fillRect(pcx - 5, py + 4, 4, 4);
      ctx.fillRect(pcx + 1, py + 4, 4, 4);
      ctx.fillRect(pcx - 6, py + 5, 12, 4);
      ctx.fillRect(pcx - 4, py + 9, 8, 3);
      ctx.fillRect(pcx - 2, py + 12, 4, 2);
    } else if (p.type === 'spread') {
      // 3 diagonal lines = spread
      ctx.fillStyle = '#fff';
      ctx.fillRect(pcx - 6, py + 4, 12, 2);
      ctx.fillRect(pcx - 8, py + 8, 8, 2);
      ctx.fillRect(pcx, py + 8, 8, 2);
      ctx.fillRect(pcx - 10, py + 12, 6, 2);
      ctx.fillRect(pcx + 4, py + 12, 6, 2);
    } else if (p.type === 'rapid') {
      // Fast lines = rapid
      ctx.fillStyle = '#fff';
      ctx.fillRect(pcx - 7, py + 5, 14, 2);
      ctx.fillRect(pcx - 5, py + 9, 10, 2);
      ctx.fillRect(pcx - 7, py + 13, 14, 2);
    } else if (p.type === 'shield') {
      // Shield shape — rounded top, pointed bottom
      ctx.fillStyle = '#fff';
      ctx.fillRect(pcx - 5, py + 3, 10, 2);
      ctx.fillRect(pcx - 6, py + 5, 12, 6);
      ctx.fillRect(pcx - 5, py + 11, 10, 2);
      ctx.fillRect(pcx - 3, py + 13, 6, 2);
      ctx.fillRect(pcx - 1, py + 15, 2, 1);
      ctx.fillStyle = '#44ccff';
      ctx.fillRect(pcx - 4, py + 6, 8, 4);
    } else {
      // Beam = laser (default)
      ctx.fillStyle = '#fff';
      ctx.fillRect(pcx - 8, py + 8, 16, 3);
      ctx.fillStyle = '#ff4444';
      ctx.fillRect(pcx - 6, py + 9, 12, 1);
      ctx.fillRect(pcx + 6, py + 5, 3, 9);
    }
    // Label below capsule
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 8px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.type==='spread'?'SPREAD': p.type==='rapid'?'RAPID': p.type==='laser'?'LASER': p.type==='shield'?'SHIELD':'LIFE', pcx, py + ph + 10);
    ctx.textAlign = 'left';
  }

  // ── Enemies ──
  for (const e of enemies) {
    if (!e.alive) continue;
    const sx = e.x - game.cameraX;
    if (sx+e.w < -20 || sx > W+20) continue;
    // Elite glow aura
    if (e._isElite) {
      const pulse = 0.3 + 0.15 * Math.sin(performance.now()/200);
      ctx.fillStyle = `rgba(255,40,40,${pulse.toFixed(2)})`;
      ctx.fillRect(sx - 8, e.y - 8, e.w + 16, e.h + 16);
    }
    drawEnemy(e, sx, e.y);
    // Elite HP bar + label
    if (e._isElite) {
      const barW = 60, barX = sx + e.w/2 - 30, barY = e.y - 18;
      ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(barX-1, barY-1, barW+2, 8);
      ctx.fillStyle = '#ff3333'; ctx.fillRect(barX, barY, barW * (e.hp/e.maxHp), 6);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 9px "Press Start 2P", monospace';
      ctx.textAlign = 'center'; ctx.fillText('ELITE', sx + e.w/2, barY - 4); ctx.textAlign = 'left';
    }
  }
  // Elite incoming flash
  if (game._eliteFlash > 0) {
    ctx.fillStyle = `rgba(255,0,0,${(game._eliteFlash * 0.4).toFixed(2)})`;
    ctx.fillRect(0, 0, W, H);
  }

  // ── Boss ──
  drawBoss();

  // ── Bullets ──
  for (const b of bullets) {
    const sx = b.x - game.cameraX;
    if (b.enemy) {
      if (b.type === 'boss') {
        // Neon boss bullets
        ctx.save();
        ctx.fillStyle = boss?.phase===2 ? '#ff4466' : '#cc66ff';
        ctx.beginPath(); ctx.arc(sx, b.y, 4, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(sx, b.y, 1.5, 0, Math.PI*2); ctx.fill();
        ctx.restore();
      } else if (b.type === 'shockwave') {
        // Ground shockwave
        ctx.save();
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
      // Shield bubble
      if (game.shieldTimer > 0 && game.shieldHits > 0) {
        const sx = player.x - game.cameraX + PW/2;
        const sy = player.y + PH/2;
        const pulse = Math.sin(performance.now() / 200) * 0.08;
        const baseAlpha = game.shieldTimer < 2 ? 0.15 + 0.15 * Math.sin(performance.now()/60) : 0.25; // blink when expiring
        ctx.save();
        ctx.strokeStyle = `rgba(68,200,255,${(baseAlpha + pulse + 0.3).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(sx, sy, PW * 0.8 + 4, PH * 0.65 + 4, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = `rgba(68,200,255,${(baseAlpha + pulse).toFixed(2)})`;
        ctx.beginPath(); ctx.ellipse(sx, sy, PW * 0.8 + 4, PH * 0.65 + 4, 0, 0, Math.PI * 2); ctx.fill();
        // Shield hit pips
        for (let si = 0; si < game.shieldHits; si++) {
          const pipAngle = -Math.PI/2 + si * (Math.PI * 2 / 3);
          const pipX = sx + Math.cos(pipAngle) * (PW * 0.6);
          const pipY = sy + Math.sin(pipAngle) * (PH * 0.5);
          ctx.fillStyle = '#88eeff';
          ctx.beginPath(); ctx.arc(pipX, pipY, 2.5, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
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
    ctx.font = 'bold 9px "Space Grotesk", sans-serif';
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

  // ── Damage numbers — big, readable, with outline ──
  ctx.font = 'bold 16px "Press Start 2P", monospace';
  for (const d of damageNumbers) {
    const alpha = Math.max(0, d.life/d.maxLife);
    const scale = 1 + (1 - alpha) * 0.3; // grow slightly as they fade
    ctx.globalAlpha = alpha;
    const dx = d.x - game.cameraX;
    // Black outline for readability
    ctx.fillStyle = '#000';
    ctx.fillText(d.text, dx - 1, d.y + 1);
    ctx.fillText(d.text, dx + 1, d.y + 1);
    ctx.fillText(d.text, dx - 1, d.y - 1);
    ctx.fillText(d.text, dx + 1, d.y - 1);
    // Colored text
    ctx.fillStyle = d.color;
    ctx.fillText(d.text, dx, d.y);
  }
  ctx.globalAlpha = 1;

  // ── Crosshair ──
  if (game.state === 'playing') {
    const cx = mouseX, cy = mouseY;
    const t = performance.now() / 1000;
    const pulse = 0.8 + 0.2 * Math.sin(t * 4); // subtle breathing
    const r1 = 10 * pulse, r2 = 16 * pulse;
    // Outer ring — neon glow
    ctx.strokeStyle = `rgba(255,34,68,${(0.6*pulse).toFixed(2)})`; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, r2, 0, Math.PI*2); ctx.stroke();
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
    ctx.fillStyle = '#ff4444'; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, Math.PI*2); ctx.fill();
  }

  // ── Wave reward HUD ──
  if (game.state === 'playing') {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(W-158, 4, 154, 22);
    ctx.font = 'bold 11px "Space Grotesk", sans-serif'; ctx.fillStyle = '#ff8844';
    ctx.fillText(`🔥${CONFIG.waveAgiBurn(game.wave)} AGI → ${CONFIG.waveX1xMint(game.wave)} X1X`, W-153, 18);
  }

  // ── Boss warning flash ──
  if (boss && !boss.defeated && boss.phase === 2) {
    ctx.fillStyle = `rgba(255,0,34,${0.02 + 0.02 * Math.sin(performance.now()/200)})`;
    ctx.fillRect(0, 0, W, H);
  }

  ctx.restore();

  // ── Boss warning overlay ──
  if (game._bossWarning && !game._bossTriggered) {
    const wt = game._bossWarningTimer;
    const flash = Math.sin(wt * 8) > 0 ? 0.15 : 0;
    ctx.fillStyle = `rgba(255,0,0,${flash.toFixed(2)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(0, H*0.38, W, 80);
    ctx.fillStyle = '#ff4466';
    ctx.font = 'bold 28px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('⚠️ WARNING ⚠️', W/2, H*0.38 + 35);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px "Press Start 2P", monospace';
    ctx.fillText('BOSS APPROACHING', W/2, H*0.38 + 62);
    ctx.textAlign = 'left';
  }

  // ── Pause screen ──
  if (game.state === 'paused') {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 28px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', W/2, H/2 - 20);
    ctx.font = 'bold 12px "Press Start 2P", monospace';
    ctx.fillStyle = '#aaa';
    ctx.fillText('Press ESC to resume', W/2, H/2 + 20);
    ctx.textAlign = 'left';
  }

  // ── Continue countdown (canvas overlay — buttons are in HTML overlay) ──
  if (game.state === 'continue') {
    const countdown = Math.ceil(game.continueTimer);
    // Update the overlay subtitle with countdown
    if (ui.overlaySubtitle) {
      ui.overlaySubtitle.textContent = `Score: ${game.score.toLocaleString()} · Wave ${game.wave} · Kills: ${game.kills}\n\n⏱️ ${countdown}s`;
    }
    // Update title with countdown color
    if (ui.overlayTitle) {
      ui.overlayTitle.textContent = countdown <= 3 ? `⚠️ ${countdown}...` : `CONTINUE? (${countdown})`;
    }
  }

  // ── Wave Announcement Overlay ──
  if (game.waveAnnounce && game.waveAnnounce.timer > 0) {
    const wa = game.waveAnnounce;
    const totalTime = 2.5;
    const fadeIn = 0.5, hold = 1.5, fadeOut = 0.5;
    const elapsed = totalTime - wa.timer;
    let alpha = 0;
    if (elapsed < fadeIn) alpha = elapsed / fadeIn;
    else if (elapsed < fadeIn + hold) alpha = 1;
    else alpha = Math.max(0, 1 - (elapsed - fadeIn - hold) / fadeOut);

    if (alpha > 0.01) {
      // Semi-transparent backdrop
      ctx.fillStyle = `rgba(0,0,0,${(0.5*alpha).toFixed(2)})`;
      ctx.fillRect(0, H*0.28, W, 120);
      // Wave number — huge retro text
      ctx.font = 'bold 42px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
      ctx.fillText(`WAVE ${wa.wave}`, W/2, H*0.28 + 55);
      // Level name — smaller, colored
      const nameColors = { 'NEON JUNGLE':'#44ff88', 'JUNGLE CANOPY':'#44ddaa', 'JUNGLE RIVER':'#44aaff', 'ANCIENT TEMPLE':'#ccaa66', 'VOLCANIC RIFT':'#ff6600' };
      const nameCol = nameColors[wa.name] || '#ffffff';
      ctx.font = 'bold 16px "Press Start 2P", monospace';
      ctx.fillStyle = nameCol.replace(')', `,${alpha.toFixed(2)})`).replace('#', 'rgba(');
      // Convert hex to rgba for alpha support
      const hex = nameCol;
      const r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), bl = parseInt(hex.slice(5,7),16);
      ctx.fillStyle = `rgba(${r},${g},${bl},${alpha.toFixed(2)})`;
      ctx.fillText(wa.name, W/2, H*0.28 + 95);
      ctx.textAlign = 'left';
    }
  }

  // ── Post-process: subtle scanlines + vignette (drawn outside shake transform) ──
  // Scanlines (cached to offscreen canvas)
  if (!render._scanlines) {
    render._scanlines = document.createElement('canvas');
    render._scanlines.width = 1; render._scanlines.height = H;
    const sc = render._scanlines.getContext('2d');
    sc.fillStyle = 'rgba(0,0,0,0.03)';
    for (let y = 0; y < H; y += 3) sc.fillRect(0, y, 1, 1);
  }
  ctx.drawImage(render._scanlines, 0, 0, 1, H, 0, 0, W, H);
  // Vignette (cached)
  if (!render._vignetteCache) {
    render._vignetteCache = ctx.createRadialGradient(W/2, H/2, W*0.35, W/2, H/2, W*0.75);
    render._vignetteCache.addColorStop(0, 'rgba(0,0,0,0)');
    render._vignetteCache.addColorStop(1, 'rgba(0,0,0,0.35)');
  }
  ctx.fillStyle = render._vignetteCache;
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
  ctx.fillStyle = pal.mid;
  ctx.beginPath();
  ctx.ellipse(sx + PW/2, sy + PH, PW*0.5, 3, 0, 0, Math.PI*2);
  ctx.fill();
  ctx.restore();
  // Subtle body aura
  ctx.save();
  ctx.globalAlpha = 0.06;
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

  // ── RAMBO HEADBAND 🎀 — always contrasts body color ──
  const hbY = sy + s * 2 + 1; // sits across the forehead
  // Pick a contrasting headband color (complementary to body mid tone)
  const midRgb = pal.mid.match(/\d+/g);
  const hbColor = midRgb ? `rgb(${255-midRgb[0]},${Math.min(255,+midRgb[1]+80)},${255-midRgb[2]})` : '#dd2233';
  const hbHi = midRgb ? `rgb(${255-midRgb[0]+20},${Math.min(255,+midRgb[1]+100)},${255-midRgb[2]+20})` : '#ff4455';
  const hbShd = midRgb ? `rgb(${Math.max(0,255-midRgb[0]-30)},${Math.min(255,+midRgb[1]+60)},${Math.max(0,255-midRgb[2]-30)})` : '#cc1122';
  // Main band
  ctx.fillStyle = hbColor;
  ctx.fillRect(sx + s * 1 + 1, hbY, s * 8, s * 0.8);
  // Highlight stripe
  ctx.fillStyle = hbHi;
  ctx.fillRect(sx + s * 1 + 1, hbY, s * 8, s * 0.3);
  // Knot on the back
  ctx.fillStyle = hbShd;
  ctx.fillRect(sx - s * 0.3, hbY - s * 0.2, s * 1.5, s * 1.2);
  // Tails flowing behind (animated!)
  const t = performance.now() / 1000;
  const wave1 = Math.sin(t * 4 + player.legFrame) * 2;
  const wave2 = Math.sin(t * 3.5 + player.legFrame + 1) * 3;
  ctx.fillStyle = hbColor;
  // Tail 1 (upper)
  ctx.fillRect(sx - s * 1.5 + wave1, hbY - s * 0.3, s * 1.5, s * 0.6);
  ctx.fillRect(sx - s * 3 + wave1 * 1.3, hbY - s * 0.1 + wave1 * 0.3, s * 1.8, s * 0.5);
  ctx.fillRect(sx - s * 4.5 + wave1 * 1.6, hbY + wave1 * 0.5, s * 1.8, s * 0.4);
  // Tail 2 (lower)
  ctx.fillStyle = hbShd;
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
    ctx.fillStyle = '#ffff44';
    ctx.beginPath(); ctx.arc(s*8, 0, s*2, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(s*8, 0, s*1, 0, Math.PI*2); ctx.fill();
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
    ctx.fillStyle = '#ffff44';
    ctx.beginPath(); ctx.arc(s*8, 0, s*1.5, 0, Math.PI*2); ctx.fill();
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
if (ui.startBtn) ui.startBtn.addEventListener('click', () => {
  if (game.state === 'continue') { declineContinue(); }
  else { startGame(); }
});
if (ui.claimBtn) ui.claimBtn.addEventListener('click', () => {
  if (game.state === 'waveClear') claimAndNext();
  else if (game.state === 'waveComplete') advanceToNextWave();
});
const continueBtn = document.getElementById('btn-continue');
if (continueBtn) continueBtn.addEventListener('click', continueGame);
// Mute button
let _musicMuted = false;
const muteBtn = document.getElementById('btn-mute');
if (muteBtn) muteBtn.addEventListener('click', () => {
  _musicMuted = !_musicMuted;
  if (_musicMuted) {
    stopMusic();
    muteBtn.textContent = '🔇';
    muteBtn.classList.add('muted');
  } else {
    startMusic();
    muteBtn.textContent = '🔊';
    muteBtn.classList.remove('muted');
  }
});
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
// Show high score on title
try {
  const guestHs = parseInt(localStorage.getItem('moltgunner_hs_guest') || '0');
  if (guestHs > 0) { const st = document.getElementById('status-text'); if (st) st.textContent = `High Score: ${guestHs.toLocaleString()} — Press START to play`; }
} catch(e) {}
loadSFX().then(() => console.log('[MoltGunner] Audio ready'));
requestAnimationFrame(loop);
