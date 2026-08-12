import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
  SystemProgram,
} from "https://esm.sh/@solana/web3.js@1.95.2";
import {
  getAssociatedTokenAddress,
  getMint,
  getAccount,
  createAssociatedTokenAccountInstruction,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from "https://esm.sh/@solana/spl-token@0.4.3";
import { CONFIG } from "./config.js";
import {
  createWalletAdapter,
  resolveWalletProvider,
  waitForWalletProvider,
} from "./wallet-adapter.mjs?v=mobile-wallet-detect-1";
import {
  classifyMobilePortrait,
  mobilePortraitCanvasSize,
  mobileWalletProviderWaitOptions,
  shouldOfferBackpackShortcut,
} from "./mobile-layout.mjs?v=mobile-wallet-detect-1";
import {
  globalAgiBurnsFromSupply,
  resolveGlobalX1xMinted,
} from "./global-stats.mjs?v=global-counters-1";

const ui = {
  connectBtn: document.getElementById("connect-btn"),
  walletPill: document.getElementById("wallet-pill"),
  walletAddress: document.getElementById("wallet-address"),
  backpackBtn: document.getElementById("backpack-btn"),
  backpackHint: document.getElementById("backpack-hint"),
  score: document.getElementById("score"),
  jumps: document.getElementById("jumps"),
  agiBurned: document.getElementById("agi-burned"),
  x1xMinted: document.getElementById("x1x-minted"),
  startBtn: document.getElementById("start-btn"),
  jumpBtn: document.getElementById("jump-btn"),
  claimBtn: document.getElementById("claim-btn"),
  status: document.getElementById("status"),
  txLinkSlot: document.getElementById("tx-link-slot"),
  overlay: document.getElementById("overlay"),
  leaderboard: document.getElementById("leaderboard"),
  toast: document.getElementById("toast"),
  rewardNotify: document.getElementById("reward-notify"),
  dailyBanner: document.getElementById("daily-banner"),
  claimingOverlay: document.getElementById("claiming-overlay"),
  hudOverlay: document.querySelector(".hud-overlay"),
  soundOverlay: null,
  soundBtn: null,
  soundSkip: null,
};

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const TEST_MODE = new URLSearchParams(window.location.search).has("test");
const canvasWrap = document.querySelector(".canvas-wrap");

if (!ctx.roundRect) {
  ctx.roundRect = function (x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    this.beginPath();
    this.moveTo(x + radius, y);
    this.lineTo(x + w - radius, y);
    this.quadraticCurveTo(x + w, y, x + w, y + radius);
    this.lineTo(x + w, y + h - radius);
    this.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    this.lineTo(x + radius, y + h);
    this.quadraticCurveTo(x, y + h, x, y + h - radius);
    this.lineTo(x, y + radius);
    this.quadraticCurveTo(x, y, x + radius, y);
    this.closePath();
  };
}

const state = {
  running: false,
  gameOver: false,
  time: 0,
  speed: 480,
  score: 0,
  jumps: 0,
  agiBurned: 0,
  x1xMinted: 0,
  obstacles: [],
  nextSpawn: 0,
  player: { x: 120, y: 0, vy: 0, grounded: true },
  lastJumpAt: 0,
  firstJumpAt: 0,
  jumpIntervals: [],
  lastGroundedAt: 0,
  jumpBufferUntil: 0,
  validRun: true,
  hitPause: 0,
  shake: 0,
  effects: [],
  themeIndex: 0,
  speedLines: [],
  isPortrait: false,
  isMobilePortrait: false,
  lights: Array.from({ length: 16 }, () => ({
    x: Math.random() * canvas.width,
    y: 40 + Math.random() * (canvas.height * 0.45),
    r: 6 + Math.random() * 10,
    a: 0.12 + Math.random() * 0.12,
    s: 2 + Math.random() * 3.5,
  })),
  clouds: [
    { x: 80, y: 60, speed: 10, scale: 1.0 },
    { x: 320, y: 90, speed: 6, scale: 0.8 },
    { x: 700, y: 70, speed: 8, scale: 0.9 },
  ],
  farClouds: [
    { x: 40, y: 40, speed: 4, scale: 1.2 },
    { x: 520, y: 35, speed: 3, scale: 1.0 },
  ],
  particles: Array.from({ length: 48 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height * 0.55,
    r: 1.2 + Math.random() * 2.4,
    a: 0.18 + Math.random() * 0.2,
    s: 6 + Math.random() * 10,
    hue: Math.random() > 0.5 ? 210 : 350,
  })),
};

let wallet = null;
let walletSelection = null;
let walletAdapter = null;
let walletDetectionInFlight = null;
let connection = new Connection(CONFIG.rpcUrl, "confirmed");
let agiDecimals = 9;
let agiTokenProgram = null;
let agiAta = null;
let x1xAta = null;
let statePda = null;
let sessionPda = null;
let sessionBump = null;
let pendingClaim = false;
let sessionActive = false;
let sessionCooldownUntil = 0;
let startingGame = false; // Prevent double startRun calls
let cachedSessionCheck = null; // Cache session existence check
let x1xAtaExists = false; // Cache X1X ATA existence
let audioCtx = null;
let lastFoot = 0;
let audioUnlocked = false;
let lastSize = { w: 0, h: 0 };
let soundPrompted = false;
let htmlAudioUnlock = null;

function showToast(text) {
  ui.toast.textContent = text;
  ui.toast.classList.remove("hidden");
  setTimeout(() => ui.toast.classList.add("hidden"), 2200);
}

function showRewardNotification(amount) {
  if (!ui.rewardNotify) return;
  ui.rewardNotify.textContent = `✓ ${amount.toFixed(1)} X1X Claimed!`;
  ui.rewardNotify.classList.remove("hidden", "fade-out");
  // Start fade out after 2 seconds
  setTimeout(() => {
    ui.rewardNotify.classList.add("fade-out");
    // Hide completely after animation
    setTimeout(() => ui.rewardNotify.classList.add("hidden"), 500);
  }, 2000);
}

function showClaimingOverlay(message = "Claiming rewards...", subtext = "Approve in your wallet") {
  if (ui.claimingOverlay) {
    const textEl = ui.claimingOverlay.querySelector(".claiming-text");
    const subtextEl = ui.claimingOverlay.querySelector(".claiming-subtext");
    if (textEl) textEl.textContent = message;
    if (subtextEl) subtextEl.textContent = subtext;
    ui.claimingOverlay.classList.remove("hidden");
  }
}

function hideClaimingOverlay() {
  if (ui.claimingOverlay) {
    ui.claimingOverlay.classList.add("hidden");
  }
}

function setStatus(text) {
  ui.status.textContent = text;
}

function clearClaimTransactionLink() {
  if (!ui.txLinkSlot) return;
  ui.txLinkSlot.replaceChildren();
  ui.txLinkSlot.classList.add("hidden");
}

function showClaimSuccessStatus(amount, signature) {
  setStatus(`Claimed ${amount.toFixed(1)} X1X! Wait ~30s for next game.`);
  clearClaimTransactionLink();
  if (!signature) return;

  const link = document.createElement("a");
  link.href = `https://x1bench.vercel.app/#${encodeURIComponent(signature)}`;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.className = "tx-link";
  link.textContent = "View Transaction on X1Bench →";
  ui.txLinkSlot.replaceChildren(link);
  ui.txLinkSlot.classList.remove("hidden");
}

function formatAddress(addr) {
  return addr ? `${addr.slice(0, 4)}...${addr.slice(-4)}` : "—";
}

async function detectWallet() {
  if (walletDetectionInFlight) return walletDetectionInFlight;
  walletDetectionInFlight = (async () => {
    const selection = await waitForWalletProvider(window, mobileWalletProviderWaitOptions(window));
    const provider = getProvider(selection);
    updateBackpackShortcut(selection?.kind || null);
    console.log("Detecting wallet...", {
      x1: !!(window.x1Wallet || window.x1wallet || window.x1),
      solana: !!window.solana,
      backpack: !!window.backpack,
    });

    if (provider) {
      ui.walletPill.textContent = "Wallet: detected ✓";
      ui.walletPill.style.color = "#16a34a";

      // Restore an already-authorized wallet without opening an approval prompt.
      if (provider.publicKey) {
        wallet = provider;
        ui.walletAddress.textContent = formatAddress(provider.publicKey.toString());
        ui.connectBtn.textContent = "Connected";
        ui.connectBtn.disabled = true;
        ui.startBtn.disabled = false;
        if (ui.jumpBtn) ui.jumpBtn.disabled = false;
        loadMintInfo();
        loadProgramState();
        setStatus("Ready! Press Start to play.");
      }
    } else {
      ui.walletPill.textContent = "Wallet: not detected";
      ui.walletPill.style.color = "#dc2626";
    }
  })();
  try {
    return await walletDetectionInFlight;
  } finally {
    walletDetectionInFlight = null;
  }
}

function setupBackpackButton() {
  if (!ui.backpackBtn) return;
  const selectionKind = resolveWalletProvider(window)?.kind || null;
  if (!shouldOfferBackpackShortcut(window, selectionKind)) return;
  ui.backpackBtn.classList.remove("hidden");
  ui.backpackHint?.classList.remove("hidden");
  ui.backpackBtn.addEventListener("click", () => {
    const targetUrl = encodeURIComponent(window.location.href);
    const ref = encodeURIComponent(window.location.hostname || "moltrunner");
    const deeplink = `backpack://browse?url=${targetUrl}&ref=${ref}`;
    // try deeplink first, then fallback to universal link
    window.location.href = deeplink;
    setTimeout(() => {
      const fallback = `https://backpack.app/ul/v1/browse/${targetUrl}?ref=${ref}`;
      window.location.href = fallback;
    }, 800);
  });
}

function updateBackpackShortcut(selectionKind) {
  const show = shouldOfferBackpackShortcut(window, selectionKind);
  ui.backpackBtn?.classList.toggle("hidden", !show);
  ui.backpackHint?.classList.toggle("hidden", !show);
}

function ensureAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
}

async function unlockAudio() {
  ensureAudio();
  if (!audioCtx) return;
  if (audioCtx.state !== "running") {
    try {
      await audioCtx.resume();
    } catch {}
  }
  // tiny silent blip to fully unlock on mobile
  try {
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    g.gain.value = 0.0001;
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.02);
  } catch {}
  audioUnlocked = audioCtx.state === "running";
}

async function primeAudio() {
  await unlockAudio();
  // iOS Safari fallback: try HTMLAudio unlock once
  if (!audioUnlocked && !htmlAudioUnlock) {
    try {
      htmlAudioUnlock = new Audio(
        "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA="
      );
      await htmlAudioUnlock.play();
    } catch {}
    await unlockAudio();
  }
  if (!audioCtx) return;
  if (audioCtx.state === "running") {
    playBlip(520, 0.06, "sine", 0.06);
  } else {
    showToast("Sound blocked. Tap again to enable.");
  }
}

function showSoundOverlay() {}
function hideSoundOverlay() {}

function playBlip(freq = 440, duration = 0.08, type = "sine", gain = 0.06) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.value = gain * (state.isPortrait ? 2.1 : 1);
  osc.connect(g);
  g.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

async function connectWallet() {
  const selection = await waitForWalletProvider(window, mobileWalletProviderWaitOptions(window));
  const provider = getProvider(selection);
  if (!provider) {
    showToast("Wallet not detected. Open in X1 or Backpack wallet browser.");
    return;
  }
  try {
    setStatus("Connecting wallet...");
    
    // Try different connection methods
    if (provider.connect) {
      await provider.connect();
    } else if (provider.request) {
      await provider.request({ method: "connect" });
    }
    
    // Get publicKey after connection
    const publicKey = provider.publicKey;
    
    if (!publicKey) {
      showToast("Could not get wallet address.");
      return;
    }
    
    wallet = provider;
    
    ui.walletAddress.textContent = formatAddress(publicKey.toString());
    ui.walletPill.textContent = "Wallet: connected ✓";
    ui.walletPill.style.color = "#16a34a";
    ui.connectBtn.textContent = "Connected";
    ui.connectBtn.disabled = true;
    ui.startBtn.disabled = false;
    if (ui.jumpBtn) ui.jumpBtn.disabled = false;
    
    console.log("Connected wallet:", publicKey.toString());
    setStatus("Loading token info...");
    
    await loadMintInfo();
    await loadProgramState();
    
    setStatus("Ready! Press Start to play.");
  } catch (err) {
    console.error("Wallet connect error:", err);
    showToast("Wallet connect failed: " + (err.message || "Unknown error"));
    setStatus("Connection failed. Try again.");
  }
}

ui.connectBtn.addEventListener("click", connectWallet);

async function loadMintInfo() {
  try {
    if (!wallet || !wallet.publicKey) {
      console.error("Wallet not ready");
      return;
    }
    
    // Ensure publicKey is a PublicKey object
    const walletPubkey = wallet.publicKey instanceof PublicKey 
      ? wallet.publicKey 
      : new PublicKey(wallet.publicKey.toString());
    
    console.log("Loading mint info for wallet:", walletPubkey.toString());
    
    const mintKey = new PublicKey(CONFIG.agiMint);
    const info = await connection.getAccountInfo(mintKey);
    if (!info) {
      console.error("AGI mint not found on chain");
      showToast("AGI mint not found. Check network.");
      return;
    }
    agiTokenProgram = info.owner;
    console.log("AGI token program:", agiTokenProgram.toString());
    
    const mint = await getMint(connection, mintKey, "confirmed", agiTokenProgram);
    agiDecimals = mint.decimals;
    console.log("AGI decimals:", agiDecimals);
    
    agiAta = await getAssociatedTokenAddress(mintKey, walletPubkey, false, agiTokenProgram);
    console.log("AGI ATA:", agiAta.toString());
    
    // Check if the ATA exists and has balance
    try {
      const ataAccount = await getAccount(connection, agiAta, "confirmed", agiTokenProgram);
      console.log("AGI ATA balance:", ataAccount.amount.toString());
    } catch (e) {
      console.log("AGI ATA check failed:", e.message);
      showToast("No AGI tokens found in wallet.");
    }
  } catch (err) {
    console.error("loadMintInfo error:", err);
    showToast("Could not load token info: " + err.message);
  }
}

async function loadProgramState() {
  try {
    if (!CONFIG.gameProgramId || !CONFIG.x1xMint) return;
    if (!wallet || !wallet.publicKey) return;
    
    // Ensure publicKey is a PublicKey object
    const walletPubkey = wallet.publicKey instanceof PublicKey 
      ? wallet.publicKey 
      : new PublicKey(wallet.publicKey.toString());
    
    const programId = new PublicKey(CONFIG.gameProgramId);
    const x1xMint = new PublicKey(CONFIG.x1xMint);
    statePda = deriveGlobalStatePda();
    console.log("State PDA:", statePda.toString());
    
    // Derive session PDA for this player
    [sessionPda, sessionBump] = PublicKey.findProgramAddressSync(
      [new TextEncoder().encode("session"), statePda.toBuffer(), walletPubkey.toBuffer()],
      programId
    );
    console.log("Session PDA:", sessionPda.toString());
    
    x1xAta = await getAssociatedTokenAddress(x1xMint, walletPubkey, false, TOKEN_PROGRAM_ID);
    console.log("X1X ATA:", x1xAta.toString());
    
    // Pre-check X1X ATA existence for faster claiming
    try {
      await getAccount(connection, x1xAta, "confirmed", TOKEN_PROGRAM_ID);
      x1xAtaExists = true;
      console.log("X1X ATA exists (pre-cached)");
    } catch {
      x1xAtaExists = false;
      console.log("X1X ATA will need to be created on first claim");
    }
    
    // Pre-check session existence
    cachedSessionCheck = await checkExistingSession();
    
    // Load global stats in background
    refreshGlobalStats();
  } catch (err) {
    console.error("loadProgramState error:", err);
    showToast("Could not derive program state.");
  }
}

async function buildStartSessionIxData() {
  // Anchor discriminator from IDL: [23, 227, 111, 142, 212, 230, 3, 175]
  return new Uint8Array([23, 227, 111, 142, 212, 230, 3, 175]);
}

// Global stats elements
const globalStatsEls = {
  agiBurns: document.getElementById("global-agi-burns"),
  x1xMinted: document.getElementById("global-x1x-minted"),
};

const GLOBAL_STATS_REFRESH_MS = 5 * 60 * 1000;
let globalStatsRefreshInFlight = null;
let globalStatsRefreshTimer = null;

function deriveGlobalStatePda() {
  const programId = new PublicKey(CONFIG.gameProgramId);
  const agiMint = new PublicKey(CONFIG.agiMint);
  const x1xMint = new PublicKey(CONFIG.x1xMint);
  return PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("state"), agiMint.toBuffer(), x1xMint.toBuffer()],
    programId,
  )[0];
}

function readU64LE(data, offset) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return view.getBigUint64(offset, true);
}

async function loadVerifiedMint(mintAddress) {
  const mintKey = new PublicKey(mintAddress);
  const accountInfo = await connection.getAccountInfo(mintKey, "confirmed");
  if (!accountInfo) throw new Error(`Mint account unavailable: ${mintAddress}`);
  return getMint(connection, mintKey, "confirmed", accountInfo.owner);
}

function formatGlobalStat(value) {
  return Math.floor(value).toLocaleString(undefined, { maximumFractionDigits: 0 });
}

async function refreshGlobalStats() {
  if (globalStatsRefreshInFlight) return globalStatsRefreshInFlight;
  if (CONFIG.mode === "mock") return null;

  globalStatsRefreshInFlight = (async () => {
    const globalStatePda = deriveGlobalStatePda();
    const [agiMintResult, stateResult, x1xMintResult] = await Promise.allSettled([
      loadVerifiedMint(CONFIG.agiMint),
      connection.getAccountInfo(globalStatePda, "confirmed"),
      loadVerifiedMint(CONFIG.x1xMint),
    ]);

    let globalAgiBurns = null;
    if (agiMintResult.status === "fulfilled") {
      globalAgiBurns = globalAgiBurnsFromSupply(
        agiMintResult.value.supply,
        agiMintResult.value.decimals,
      );
      if (globalStatsEls.agiBurns) {
        globalStatsEls.agiBurns.textContent = formatGlobalStat(globalAgiBurns);
      }
    }

    let programMintedRaw = null;
    if (stateResult.status === "fulfilled" && stateResult.value?.data?.byteLength >= 160) {
      programMintedRaw = readU64LE(stateResult.value.data, 8 + 32 * 3 + 8 * 6);
    }

    const mintSupplyRaw = x1xMintResult.status === "fulfilled"
      ? x1xMintResult.value.supply
      : null;
    const x1xDecimals = x1xMintResult.status === "fulfilled"
      ? x1xMintResult.value.decimals
      : 9;

    let x1x = null;
    if (programMintedRaw !== null || mintSupplyRaw !== null) {
      x1x = resolveGlobalX1xMinted({
        programMintedRaw,
        mintSupplyRaw,
        decimals: x1xDecimals,
      });
      if (globalStatsEls.x1xMinted) {
        globalStatsEls.x1xMinted.textContent = formatGlobalStat(x1x.minted);
      }
      if (x1x.consistent === false) {
        console.warn("Global X1X minted differs from current mint supply", x1x);
      }
    }

    window.__moltrunnerGlobalStats = {
      globalAgiBurns,
      globalX1xMinted: x1x?.minted ?? null,
      x1xSupply: x1x?.supply ?? null,
      x1xConsistent: x1x?.consistent ?? null,
      updatedAt: new Date().toISOString(),
    };
    return window.__moltrunnerGlobalStats;
  })();

  try {
    return await globalStatsRefreshInFlight;
  } catch (err) {
    console.warn("Could not refresh global stats; retaining last known values:", err.message);
    return null;
  } finally {
    globalStatsRefreshInFlight = null;
  }
}

function refreshVisibleGlobalStats() {
  if (!document.hidden) void refreshGlobalStats();
}

function startGlobalStatsRefresh() {
  if (globalStatsRefreshTimer !== null) return;
  void refreshGlobalStats();
  globalStatsRefreshTimer = setInterval(() => {
    if (!document.hidden) void refreshGlobalStats();
  }, GLOBAL_STATS_REFRESH_MS);
  window.addEventListener("focus", refreshVisibleGlobalStats);
  document.addEventListener("visibilitychange", refreshVisibleGlobalStats);
}

async function checkExistingSession() {
  if (!sessionPda) return null;
  try {
    const info = await connection.getAccountInfo(sessionPda);
    if (info && info.data.length > 0) {
      // Session exists - check if it's claimed
      // Data layout: 8 (discriminator) + 32 (player) + 8 (start_slot) + 8 (last_claim_slot) + 1 (claimed) + 1 (bump)
      const claimed = info.data[8 + 32 + 8 + 8] === 1;
      return { exists: true, claimed };
    }
  } catch (err) {
    console.log("No existing session");
  }
  return null;
}

async function startSessionOnChain(skipChecks = false) {
  if (CONFIG.mode === "mock" || !CONFIG.gameProgramId) {
    sessionActive = true;
    return true;
  }
  
  // Check if we're in cooldown period
  if (!skipChecks && sessionCooldownUntil > Date.now()) {
    const secsLeft = Math.ceil((sessionCooldownUntil - Date.now()) / 1000);
    console.log(`Session cooldown: ${secsLeft}s remaining`);
    setStatus(`Cooldown: ${secsLeft}s before next game`);
    sessionActive = true;
    return true;
  }
  
  try {
    // Use already-loaded data (should be cached from page load)
    if (!statePda || !sessionPda) {
      console.log("Program state not ready, playing offline");
      sessionActive = true;
      return true;
    }
    
    // Ensure publicKey is a PublicKey object
    const walletPubkey = wallet.publicKey instanceof PublicKey 
      ? wallet.publicKey 
      : new PublicKey(wallet.publicKey.toString());
    
    const programId = new PublicKey(CONFIG.gameProgramId);
    const ixData = await buildStartSessionIxData();
    
    const ixKeys = [
      { pubkey: statePda, isSigner: false, isWritable: false },
      { pubkey: sessionPda, isSigner: false, isWritable: true },
      { pubkey: walletPubkey, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ];
    
    // Build transaction - get blockhash (this is the main network call)
    const tx = new Transaction();
    tx.add(
      new TransactionInstruction({
        programId,
        keys: ixKeys,
        data: ixData,
      })
    );
    
    tx.feePayer = walletPubkey;
    const { blockhash } = await connection.getLatestBlockhash();
    tx.recentBlockhash = blockhash;
    
    wallet.assertCurrentAccount?.();
    const signed = await wallet.signTransaction(tx);
    const sig = await connection.sendRawTransaction(signed.serialize());
    console.log("Session tx sent:", sig);
    await connection.confirmTransaction(sig, "confirmed");
    console.log("Session confirmed!");
    
    sessionActive = true;
    return true;
  } catch (err) {
    console.error("Start session failed:", err);
    // If session already exists or any account issue, try to continue
    if (err.message?.includes("already in use") || err.message?.includes("0x0")) {
      sessionActive = true;
      return true;
    }
    // For user rejection, don't show error - just return false
    if (err.message?.includes("User rejected") || err.message?.includes("rejected")) {
      return false;
    }
    console.log("Session error, playing offline");
    sessionActive = true; // Let them play anyway
    return true;
  }
}

function getProvider(selection = resolveWalletProvider(window)) {
  if (!selection) return null;
  if (walletSelection?.provider !== selection.provider || walletSelection?.kind !== selection.kind) {
    walletSelection = selection;
    walletAdapter = createWalletAdapter(selection, { Transaction });
  }
  return walletAdapter;
}

function resetGame() {
  clearClaimTransactionLink();
  state.running = false;
  state.gameOver = false;
  state.time = 0;
  state.speed = 480;
  state.score = 0;
  state.jumps = 0;
  state.agiBurned = 0;
  state.x1xMinted = 0;
  state.obstacles = [];
  state.nextSpawn = 1.2;
  state.player.y = 0;
  state.player.vy = 0;
  state.player.grounded = true;
  state.lastJumpAt = 0;
  state.firstJumpAt = 0;
  state.jumpIntervals = [];
  state.lastGroundedAt = performance.now();
  state.jumpBufferUntil = 0;
  state.validRun = true;
  state.hitPause = 0;
  state.shake = 0;
  state.effects = [];
  state.themeIndex = 0;
  state.speedLines = [];
  state.lights = Array.from({ length: 16 }, () => ({
    x: Math.random() * canvas.width,
    y: 40 + Math.random() * (canvas.height * 0.45),
    r: 6 + Math.random() * 10,
    a: 0.12 + Math.random() * 0.12,
    s: 2 + Math.random() * 3.5,
  }));
  pendingClaim = false;
  ui.claimBtn.disabled = true;
  updateHUD();
}

function resizeGame() {
  const rect = canvasWrap.getBoundingClientRect();
  const viewportWidth = window.visualViewport?.width || window.innerWidth;
  const viewportHeight = window.visualViewport?.height || window.innerHeight;
  const isPortrait = viewportHeight > viewportWidth;
  const isMobilePortrait = classifyMobilePortrait(window);
  document.body.classList.toggle("portrait", isPortrait);
  document.body.classList.toggle("mobile-portrait", isMobilePortrait);
  state.isPortrait = isPortrait;
  state.isMobilePortrait = isMobilePortrait;

  let targetW = rect.width;
  let targetH = rect.height;
  if (isMobilePortrait) {
    const mobileSize = mobilePortraitCanvasSize();
    targetW = mobileSize.width;
    targetH = mobileSize.height;
  } else if (isPortrait) {
    // 9:16
    targetH = rect.height;
    targetW = (targetH * 9) / 16;
    if (targetW > rect.width) {
      targetW = rect.width;
      targetH = (targetW * 16) / 9;
    }
  } else {
    // 1280:560
    targetW = rect.width;
    targetH = (targetW * 560) / 1280;
    if (targetH > rect.height) {
      targetH = rect.height;
      targetW = (targetH * 1280) / 560;
    }
  }

  const w = isMobilePortrait ? targetW : Math.max(320, Math.floor(targetW));
  const h = isMobilePortrait ? targetH : Math.max(480, Math.floor(targetH));
  if (w === lastSize.w && h === lastSize.h) return;
  lastSize = { w, h };
  canvas.width = w;
  canvas.height = h;
  state.player.x = Math.round(canvas.width * (isPortrait ? 0.08 : 0.16));
  const particleCount = isPortrait ? 28 : 48;
  state.particles = Array.from({ length: particleCount }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height * 0.55,
    r: 1.2 + Math.random() * 2.4,
    a: 0.18 + Math.random() * 0.2,
    s: 6 + Math.random() * 10,
    hue: Math.random() > 0.5 ? 210 : 350,
  }));
  const lightCount = isPortrait ? 10 : 16;
  state.lights = Array.from({ length: lightCount }, () => ({
    x: Math.random() * canvas.width,
    y: 40 + Math.random() * (canvas.height * 0.45),
    r: 6 + Math.random() * 10,
    a: 0.12 + Math.random() * 0.12,
    s: 2 + Math.random() * 3.5,
  }));
  state.clouds = [
    { x: 80, y: 60, speed: 10, scale: 1.0 },
    { x: 320, y: 90, speed: 6, scale: 0.8 },
    { x: 700, y: 70, speed: 8, scale: 0.9 },
  ];
  state.farClouds = [
    { x: 40, y: 40, speed: 4, scale: 1.2 },
    { x: 520, y: 35, speed: 3, scale: 1.0 },
  ];
}

async function startRun() {
  // Prevent double calls
  if (startingGame) {
    console.log("Already starting game, ignoring duplicate call");
    return;
  }
  
  if (!wallet && !TEST_MODE) {
    showToast("Connect wallet first.");
    return;
  }
  
  // Check cooldown first (instant check)
  if (sessionCooldownUntil > Date.now()) {
    const secsLeft = Math.ceil((sessionCooldownUntil - Date.now()) / 1000);
    showToast(`Cooldown: wait ${secsLeft}s`);
    return;
  }
  
  startingGame = true;
  unlockAudio();
  ensureAudio();
  playBlip(520, 0.08, "triangle", 0.05);
  
  // ALWAYS require session approval before game starts
  if (wallet && CONFIG.mode !== "mock" && CONFIG.gameProgramId) {
    // Show overlay and pause until session is approved
    showClaimingOverlay("Starting session...", "Approve in wallet");
    ui.startBtn.disabled = true;
    
    try {
      const ok = await startSessionOnChain();
      hideClaimingOverlay();
      ui.startBtn.disabled = false;
      
      if (!ok) {
        showToast("Session cancelled.");
        setStatus("Approve session to play.");
        startingGame = false;
        return;
      }
      
      // Session approved - NOW start game
      resetGame();
      state.running = true;
      ui.overlay.classList.add("hidden");
      setStatus("Go! Claim rewards after game over.");
      
    } catch (err) {
      hideClaimingOverlay();
      ui.startBtn.disabled = false;
      console.error("Session error:", err);
      
      if (err.message?.includes("rejected") || err.message?.includes("User rejected")) {
        showToast("Session cancelled.");
        setStatus("Approve session to play.");
      } else {
        showToast("Session failed.");
        setStatus("Try again.");
      }
      startingGame = false;
      return;
    }
  } else {
    // Mock mode or no wallet - start immediately
    resetGame();
    state.running = true;
    sessionActive = true;
    ui.overlay.classList.add("hidden");
    setStatus("Running… claim after death.");
  }
  
  startingGame = false;
}

ui.startBtn.addEventListener("click", (e) => {
  e.stopPropagation(); // Prevent bubbling to overlay/canvas handlers
  startRun();
});

function jump() {
  if (!state.running || state.gameOver) return;
  unlockAudio();
  const now = performance.now();
  state.jumpBufferUntil = now + 140;
  if (state.player.grounded || now - state.lastGroundedAt < 120) {
    state.jumpBufferUntil = 0;
    const now = performance.now();
    if (!state.firstJumpAt) state.firstJumpAt = now;
    const since = state.lastJumpAt ? (now - state.lastJumpAt) / 1000 : 999;
    state.lastJumpAt = now;
    // Anti-bot: require at least ~0.6s between jumps on average
    if (since < 0.55) {
      state.validRun = false;
      setStatus("Run invalidated (too-fast jumps).");
    }
    if (since < 3) {
      state.jumpIntervals.push(since);
      if (state.jumpIntervals.length > 6) state.jumpIntervals.shift();
      const avg = state.jumpIntervals.reduce((a, b) => a + b, 0) / state.jumpIntervals.length;
      if (avg < 0.55) {
        state.validRun = false;
        setStatus("Run invalidated (too-fast jumps).");
      }
    }
    ensureAudio();
    playBlip(680, 0.09, "square", 0.06);
    if (navigator.vibrate) {
      navigator.vibrate(12);
    }
    state.player.vy = -820;
    state.player.grounded = false;
    state.jumps += 1;
    state.agiBurned = state.jumps * CONFIG.burnPerJump;
    state.x1xMinted = calcMintEstimate(state.jumps);
    pendingClaim = true;
    ui.claimBtn.disabled = true;
    addDust(state.player.x + 12, groundY() - 2);
    pulseHud();
    updateHUD();
  }
}

if (ui.jumpBtn) {
  ui.jumpBtn.addEventListener("click", jump);
}
ui.overlay.addEventListener("click", (e) => {
  e.preventDefault();
  if (!audioUnlocked) primeAudio();
  // Only start if not running, not game over, and not claiming
  if (!state.running && !state.gameOver && !pendingClaim) startRun();
});
canvas.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  if (!audioUnlocked) primeAudio();
  if (!state.running && !state.gameOver && !pendingClaim) {
    startRun();
  } else if (state.running) {
    jump();
  }
});
canvas.addEventListener(
  "touchstart",
  (e) => {
    e.preventDefault();
  },
  { passive: false }
);
window.addEventListener("keydown", (e) => {
  if (e.code === "Space") {
    e.preventDefault();
    jump();
  }
  if (e.key?.toLowerCase() === "f") {
    toggleFullscreen();
  }
});

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
}

function spawnObstacle() {
  const sizeScale = state.isPortrait ? 0.85 : 1;
  const w = (34 + Math.random() * 18) * sizeScale;
  const h = (30 + Math.random() * 16) * sizeScale;
  const kind = Math.random() < 0.45 ? "orb" : "cube";
  const spawnPad = state.isPortrait ? Math.max(240, canvas.width * 0.55) : 60;
  state.obstacles.push({ x: canvas.width + spawnPad, y: groundY() - h, w, h, kind });
}

function groundY() {
  return canvas.height - 60;
}

function update(dt) {
  if (!state.running) return;
  if (state.hitPause > 0) {
    state.hitPause -= dt;
    return;
  }
  state.time += dt;
  state.score += dt * 18; // fast scoring

  state.nextSpawn -= dt;
  if (state.nextSpawn <= 0) {
    spawnObstacle();
    state.nextSpawn = 1.0 + Math.random() * 0.9; // 1-1.9s
  }

  state.player.vy += 2100 * dt;
  state.player.y += state.player.vy * dt;
  if (state.player.y > 0) {
    state.player.y = 0;
    state.player.vy = 0;
    state.player.grounded = true;
    state.lastGroundedAt = performance.now();
    if (state.jumpBufferUntil > performance.now()) {
      state.jumpBufferUntil = 0;
      jump();
    }
  }

  const baseSpeed = 460;
  const score = Math.floor(state.score);
  const tier1 = score >= 500 ? 40 : 0;
  const tier2 = score >= 1000 ? 40 : 0;
  const tierN = score > 1000 ? Math.floor((score - 1000) / 1000) * 20 : 0;
  const speedScale = state.isPortrait ? 0.92 : 1;
  state.speed = (baseSpeed + tier1 + tier2 + tierN) * speedScale;
  state.themeIndex = score >= 2000 ? 2 : score >= 1000 ? 1 : 0;

  state.obstacles.forEach((o) => (o.x -= state.speed * dt));
  state.obstacles = state.obstacles.filter((o) => o.x + o.w > -20);

  // update parallax with real dt
  state.particles.forEach((p) => {
    p.x -= p.s * dt;
    if (p.x < -10) p.x = canvas.width + 10;
  });
  state.lights.forEach((l) => {
    l.x -= l.s * dt * 0.9;
    if (l.x < -20) l.x = canvas.width + 20;
  });
  state.farClouds.forEach((c) => {
    c.x -= c.speed * dt;
    if (c.x < -140) c.x = canvas.width + 140;
  });
  state.clouds.forEach((c) => {
    c.x -= c.speed * dt * 1.1;
    if (c.x < -140) c.x = canvas.width + 140;
  });

  if (state.speed > 520 && Math.random() < (state.isPortrait ? 0.16 : 0.25)) {
    state.speedLines.push({
      x: canvas.width + 20,
      y: 60 + Math.random() * (groundY() - 140),
      w: 40 + Math.random() * 60,
      a: 0.12 + Math.random() * 0.18,
    });
  }
  state.speedLines = state.speedLines
    .map((l) => ({ ...l, x: l.x - (state.speed * 0.7) * dt }))
    .filter((l) => l.x + l.w > -30);

  // collision
  const px = state.player.x;
  const clawDims = getPixelClawDims();
  const py = groundY() - clawDims.height + state.player.y;
  const pw = clawDims.width;
  const ph = clawDims.height;
  for (const o of state.obstacles) {
    if (px < o.x + o.w && px + pw > o.x && py < o.y + o.h && py + ph > o.y) {
      endGame();
      break;
    }
  }

  state.effects = state.effects
    .map((e) => ({ ...e, life: e.life - dt, x: e.x + e.vx * dt, y: e.y + e.vy * dt, vy: e.vy + 160 * dt }))
    .filter((e) => e.life > 0);

  updateHUD();
}

function endGame() {
  state.running = false;
  state.gameOver = true;
  ensureAudio();
  playBlip(160, 0.2, "sawtooth", 0.06);
  if (navigator.vibrate) {
    navigator.vibrate([18, 40, 18]);
  }
  state.hitPause = 0.06;
  state.shake = 1;
  addImpact(state.player.x + 20, groundY() - 12);
  ui.overlay.classList.remove("hidden");
  if (!state.validRun) {
    setStatus("Game over. Run invalidated (too fast). No rewards.");
    pendingClaim = false;
    ui.claimBtn.disabled = true;
  } else {
    setStatus("Game over. Claim rewards to mint X1X.");
  }
  if (state.jumps > 0 && state.validRun) {
    pendingClaim = true;
    ui.claimBtn.disabled = false;
  }
  updateLeaderboard(Math.floor(state.score), wallet?.publicKey?.toString());
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const shakeX = state.shake > 0 ? (Math.random() - 0.5) * 8 * state.shake : 0;
  const shakeY = state.shake > 0 ? (Math.random() - 0.5) * 6 * state.shake : 0;
  if (state.shake > 0) state.shake *= 0.88;
  ctx.save();
  ctx.translate(shakeX, shakeY);

  // Simple clean sky gradient
  const grd = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grd.addColorStop(0, "#87CEEB");
  grd.addColorStop(0.5, "#E0F6FF");
  grd.addColorStop(1, "#FFF5E6");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Simple sun
  ctx.fillStyle = "rgba(255, 200, 100, 0.3)";
  ctx.beginPath();
  ctx.arc(canvas.width - 100, 80, 50, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 220, 150, 0.5)";
  ctx.beginPath();
  ctx.arc(canvas.width - 100, 80, 30, 0, Math.PI * 2);
  ctx.fill();

  // Simple clouds
  ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
  state.clouds.forEach((c) => {
    drawCloud(c.x, c.y, c.scale);
  });

  // Simple ground
  ctx.fillStyle = "#8B7355";
  ctx.fillRect(0, groundY(), canvas.width, canvas.height - groundY());
  ctx.fillStyle = "#6B5344";
  ctx.fillRect(0, groundY(), canvas.width, 4);

  // Ground texture lines
  ctx.strokeStyle = "rgba(0, 0, 0, 0.1)";
  ctx.lineWidth = 1;
  for (let x = 0; x < canvas.width; x += 20) {
    ctx.beginPath();
    ctx.moveTo(x, groundY() + 5);
    ctx.lineTo(x + 8, groundY() + 5);
    ctx.stroke();
  }

  // Player (MoltRunner)
  const px = state.player.x;
  const clawDims = getPixelClawDims();
  const py = groundY() - clawDims.height + state.player.y;
  const bob = Math.sin(state.time * 6) * 1.5;
  const leg = Math.sin(state.time * 10) > 0 ? 6 : 0;
  drawPixelClaw(ctx, px, py + bob, leg);

  // Cute scary robot enemies
  state.obstacles.forEach((o) => {
    const bobble = Math.sin(state.time * 8 + o.x) * 2;
    
    if (o.kind === "orb") {
      // Flying drone bot - cute but menacing
      const cx = o.x + o.w / 2;
      const cy = o.y + o.h / 2 + bobble;
      
      // Body glow
      ctx.fillStyle = "rgba(147, 51, 234, 0.3)";
      ctx.beginPath();
      ctx.ellipse(cx, cy, o.w/2 + 4, o.h/2 + 4, 0, 0, Math.PI * 2);
      ctx.fill();
      
      // Main body
      const bodyGrad = ctx.createRadialGradient(cx, cy - 5, 0, cx, cy, o.w/2);
      bodyGrad.addColorStop(0, "#a855f7");
      bodyGrad.addColorStop(1, "#6b21a8");
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, o.w/2, o.h/2, 0, 0, Math.PI * 2);
      ctx.fill();
      
      // Visor/face plate
      ctx.fillStyle = "#1e1b4b";
      ctx.beginPath();
      ctx.ellipse(cx, cy, o.w/2 - 4, o.h/2 - 5, 0, 0, Math.PI * 2);
      ctx.fill();
      
      // Glowing eyes (menacing)
      ctx.fillStyle = "#ff0000";
      ctx.shadowColor = "#ff0000";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.ellipse(cx - 7, cy - 2, 4, 5, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 7, cy - 2, 4, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      
      // Eye highlights
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(cx - 8, cy - 4, 1.5, 0, Math.PI * 2);
      ctx.arc(cx + 6, cy - 4, 1.5, 0, Math.PI * 2);
      ctx.fill();
      
      // Little antenna
      ctx.strokeStyle = "#a855f7";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - o.h/2);
      ctx.lineTo(cx, cy - o.h/2 - 6);
      ctx.stroke();
      ctx.fillStyle = "#ff0000";
      ctx.beginPath();
      ctx.arc(cx, cy - o.h/2 - 7, 3, 0, Math.PI * 2);
      ctx.fill();
      
    } else {
      // Ground robot - cute box bot with angry face
      const rx = o.x;
      const ry = o.y + bobble * 0.5;
      
      // Shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
      ctx.beginPath();
      ctx.ellipse(rx + o.w/2, groundY() - 2, o.w/2 + 2, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      
      // Legs
      ctx.fillStyle = "#374151";
      ctx.fillRect(rx + o.w * 0.2, ry + o.h - 2, 6, 8);
      ctx.fillRect(rx + o.w * 0.6, ry + o.h - 2, 6, 8);
      
      // Main body
      const botGrad = ctx.createLinearGradient(rx, ry, rx, ry + o.h);
      botGrad.addColorStop(0, "#6b7280");
      botGrad.addColorStop(0.5, "#4b5563");
      botGrad.addColorStop(1, "#374151");
      ctx.fillStyle = botGrad;
      ctx.roundRect(rx, ry, o.w, o.h, 6);
      ctx.fill();
      
      // Face plate
      ctx.fillStyle = "#1f2937";
      ctx.roundRect(rx + 4, ry + 4, o.w - 8, o.h * 0.6, 4);
      ctx.fill();
      
      // Angry eyes
      ctx.fillStyle = "#fbbf24";
      ctx.shadowColor = "#fbbf24";
      ctx.shadowBlur = 6;
      // Angry eyebrow shape
      ctx.beginPath();
      ctx.moveTo(rx + 8, ry + 12);
      ctx.lineTo(rx + 14, ry + 16);
      ctx.lineTo(rx + 8, ry + 20);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(rx + o.w - 8, ry + 12);
      ctx.lineTo(rx + o.w - 14, ry + 16);
      ctx.lineTo(rx + o.w - 8, ry + 20);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      
      // Angry mouth
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rx + o.w * 0.3, ry + o.h * 0.55);
      ctx.lineTo(rx + o.w * 0.5, ry + o.h * 0.5);
      ctx.lineTo(rx + o.w * 0.7, ry + o.h * 0.55);
      ctx.stroke();
      
      // Antenna
      ctx.fillStyle = "#6b7280";
      ctx.fillRect(rx + o.w/2 - 2, ry - 8, 4, 10);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(rx + o.w/2, ry - 10, 4, 0, Math.PI * 2);
      ctx.fill();
      
      // Side panels
      ctx.fillStyle = "#9ca3af";
      ctx.fillRect(rx - 3, ry + o.h * 0.3, 4, o.h * 0.4);
      ctx.fillRect(rx + o.w - 1, ry + o.h * 0.3, 4, o.h * 0.4);
    }
  });

  // Simple dust effects
  state.effects.forEach((e) => {
    ctx.fillStyle = `rgba(139, 115, 85, ${0.5 * (e.life / e.max)})`;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
    ctx.fill();
  });

  if (!wallet && !TEST_MODE) {
    ctx.fillStyle = "#666";
    ctx.font = "14px 'Space Grotesk'";
    ctx.fillText("Connect wallet to play", 20, 30);
  }

  ctx.restore();
}

function drawCloud(x, y, scale = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, 40 * scale, 16 * scale, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 30 * scale, y + 4 * scale, 25 * scale, 12 * scale, 0, 0, Math.PI * 2);
  ctx.ellipse(x - 30 * scale, y + 4 * scale, 20 * scale, 10 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
}

function updateHUD() {
  ui.score.textContent = Math.floor(state.score).toString();
  ui.jumps.textContent = state.jumps.toString();
  ui.agiBurned.textContent = state.agiBurned.toFixed(2);
  ui.x1xMinted.textContent = state.x1xMinted.toFixed(1);
}

function calcMintEstimate(jumps) {
  const burn = jumps * CONFIG.burnPerJump;
  const base = jumps * CONFIG.mintPerJump;
  if (burn <= CONFIG.curveStartAgi) return base;
  const rate = Math.max(Math.sqrt(CONFIG.curveStartAgi / burn), CONFIG.minRateFloor);
  return base * rate;
}

function pulseHud() {
  if (!ui.hudOverlay) return;
  ui.hudOverlay.classList.remove("pulse");
  void ui.hudOverlay.offsetWidth;
  ui.hudOverlay.classList.add("pulse");
}

async function buildClaimIxData(jumps) {
  // Anchor discriminator from IDL: [62, 198, 214, 193, 213, 159, 108, 210]
  const discriminator = new Uint8Array([62, 198, 214, 193, 213, 159, 108, 210]);
  const data = new Uint8Array(16);
  data.set(discriminator, 0);
  let n = BigInt(jumps);
  for (let i = 0; i < 8; i++) {
    data[8 + i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return data;
}

function getPixelClawDims() {
  const scale = state.isPortrait ? 0.85 : 1;
  const s = 3.4 * 1.4 * scale;
  const bodyRows = 8;
  const feetHeight = 1.5;
  const width = s * 10;
  const height = s * (bodyRows + feetHeight);
  return { s, width, height };
}

function drawPixelClaw(ctx, x, y, legOffset = 0) {
  const { s } = getPixelClawDims();
  const red = "#ef233c";
  const redDark = "#c1121f";
  const redLight = "#ff5c7a";
  const eye = "#0f172a";
  const eyeHi = "#ffffff";

  // body base (pixel circle-ish) - OpenClaw/MoltBot style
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

  // draw body
  shape.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      if (row[rx] === "1") {
        const shade = ry <= 2 ? redLight : ry >= 6 ? redDark : red;
        ctx.fillStyle = shade;
        ctx.fillRect(x + rx * s, y + ry * s, s, s);
      }
    }
  });

  // ears
  ctx.fillStyle = red;
  ctx.fillRect(x - s * 1, y + s * 3, s * 2, s * 2);
  ctx.fillRect(x + s * 9, y + s * 3, s * 2, s * 2);

  // antennae
  ctx.fillStyle = red;
  ctx.fillRect(x + s * 3, y - s * 2, s, s * 2);
  ctx.fillRect(x + s * 6, y - s * 2, s, s * 2);

  // eyes
  ctx.fillStyle = eye;
  ctx.fillRect(x + s * 3, y + s * 3, s * 2.4, s * 2.4);
  ctx.fillRect(x + s * 6, y + s * 3, s * 2.4, s * 2.4);
  ctx.fillStyle = eyeHi;
  ctx.fillRect(x + s * 4, y + s * 3, s * 0.9, s * 0.9);
  ctx.fillRect(x + s * 7, y + s * 3, s * 0.9, s * 0.9);

  // tiny arms
  ctx.fillStyle = red;
  ctx.fillRect(x - s * 0.6, y + s * 5, s * 0.6, s * 1.2);
  ctx.fillRect(x + s * 10, y + s * 5, s * 0.6, s * 1.2);

  // blush
  ctx.fillStyle = "rgba(255, 180, 193, 0.55)";
  ctx.fillRect(x + s * 2.2, y + s * 5.2, s * 1.2, s * 0.8);
  ctx.fillRect(x + s * 6.6, y + s * 5.2, s * 1.2, s * 0.8);

  // feet
  ctx.fillStyle = redDark;
  ctx.fillRect(x + s * 3, y + s * 8, s * 2, s * 1.5);
  ctx.fillRect(x + s * (6 + legOffset / 6), y + s * 8, s * 2, s * 1.5);
}

function addDust(x, y) {
  for (let i = 0; i < 6; i++) {
    state.effects.push({
      x: x + Math.random() * 12 - 6,
      y: y + Math.random() * 4,
      vx: (Math.random() - 0.5) * 60,
      vy: -30 - Math.random() * 40,
      r: 2 + Math.random() * 2,
      life: 0.35 + Math.random() * 0.2,
      max: 0.55,
    });
  }
}

function addImpact(x, y) {
  for (let i = 0; i < 12; i++) {
    state.effects.push({
      x: x + Math.random() * 18 - 9,
      y: y + Math.random() * 8,
      vx: (Math.random() - 0.5) * 120,
      vy: -60 - Math.random() * 80,
      r: 2 + Math.random() * 3,
      life: 0.5 + Math.random() * 0.3,
      max: 0.8,
    });
  }
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.03, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

function renderGameToText() {
  const clawDims = getPixelClawDims();
  const payload = {
    mode: state.running ? "running" : state.gameOver ? "gameOver" : "idle",
    score: Math.floor(state.score),
    jumps: state.jumps,
    agiBurned: Number(state.agiBurned.toFixed(2)),
    x1xMinted: Number(state.x1xMinted.toFixed(1)),
    player: {
      x: state.player.x,
      y: groundY() - clawDims.height + state.player.y,
      grounded: state.player.grounded,
    },
    obstacles: state.obstacles.map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h, kind: o.kind })),
    note: "origin top-left; +x right, +y down",
  };
  return JSON.stringify(payload);
}
window.render_game_to_text = renderGameToText;

window.advanceTime = (ms) => {
  const steps = Math.max(1, Math.round(ms / (1000 / 60)));
  for (let i = 0; i < steps; i++) update(1 / 60);
  draw();
};

function updateLeaderboard(score, address) {
  if (!address) return;
  const key = "x1_lb";
  const list = JSON.parse(localStorage.getItem(key) || "[]");
  list.push({ score, address });
  list.sort((a, b) => b.score - a.score);
  const top = list.slice(0, 3);
  localStorage.setItem(key, JSON.stringify(top));
  ui.leaderboard.innerHTML = top
    .map((t, i) => `<div class="lb-pill">#${i + 1} ${formatAddress(t.address)} · ${t.score}</div>`)
    .join("");
  updateDailyBanner(score);
}

function initLeaderboard() {
  const key = "x1_lb";
  const list = JSON.parse(localStorage.getItem(key) || "[]");
  ui.leaderboard.innerHTML = list
    .map((t, i) => `<div class="lb-pill">#${i + 1} ${formatAddress(t.address)} · ${t.score}</div>`)
    .join("");
}

ui.claimBtn.addEventListener("click", async () => {
  if (!wallet) {
    showToast("Connect wallet first.");
    return;
  }
  
  // IMPORTANT: Capture jumps immediately before any async operations
  // because resetGame() can reset state.jumps if user clicks Start during claim
  const jumpsToClaim = Math.floor(state.jumps);
  const agiBurnedToClaim = state.agiBurned;
  const x1xMintedEstimate = state.x1xMinted;
  
  console.log("Claim clicked - jumps:", jumpsToClaim, "validRun:", state.validRun);
  if (!state.validRun || jumpsToClaim <= 0) {
    showToast("No rewards to claim.");
    return;
  }
  
  // Disable buttons during claim to prevent race conditions
  ui.claimBtn.disabled = true;
  ui.startBtn.disabled = true;
  if (CONFIG.mode === "mock") {
    showToast(`Mock claim: ${jumpsToClaim} jumps → ${x1xMintedEstimate.toFixed(1)} X1X minted!`);
    pendingClaim = false;
    sessionActive = false;
    ui.claimBtn.disabled = true;
    ui.startBtn.disabled = false;
    return;
  }
  if (!CONFIG.gameProgramId || !CONFIG.x1xMint) {
    showToast("Program not configured.");
    ui.claimBtn.disabled = false;
    ui.startBtn.disabled = false;
    return;
  }

  try {
    // Show overlay immediately
    showClaimingOverlay("Claiming rewards...", "Approve in wallet");
    setStatus("Approve claim in wallet...");
    
    // Use cached wallet pubkey
    const walletPubkey = wallet.publicKey instanceof PublicKey 
      ? wallet.publicKey 
      : new PublicKey(wallet.publicKey.toString());
    
    // All these should already be cached from loadMintInfo/loadProgramState
    if (!agiAta || !statePda || !sessionPda || !x1xAta) {
      hideClaimingOverlay();
      showToast("Please refresh and try again.");
      ui.claimBtn.disabled = false;
      ui.startBtn.disabled = false;
      return;
    }
    
    const burnAmount = BigInt(Math.round(agiBurnedToClaim * Math.pow(10, agiDecimals || 9)));
    console.log("Claiming:", jumpsToClaim, "jumps, burning:", agiBurnedToClaim, "AGI");

    const claimJumps = jumpsToClaim;
    console.log("Building claim for", claimJumps, "jumps");
    const ixData = await buildClaimIxData(claimJumps);
    console.log("Claim ixData (hex):", Array.from(ixData).map(b => b.toString(16).padStart(2, '0')).join(''));
    const programId = new PublicKey(CONFIG.gameProgramId);
    const agiMint = new PublicKey(CONFIG.agiMint);
    const x1xMint = new PublicKey(CONFIG.x1xMint);

    // Updated keys to include session account
    const ixKeys = [
      { pubkey: statePda, isSigner: false, isWritable: true },
      { pubkey: sessionPda, isSigner: false, isWritable: true },
      { pubkey: walletPubkey, isSigner: true, isWritable: true },
      { pubkey: agiMint, isSigner: false, isWritable: true },
      { pubkey: agiAta, isSigner: false, isWritable: true },
      { pubkey: x1xMint, isSigner: false, isWritable: true },
      { pubkey: x1xAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ];

    console.log("Claim instruction keys:", ixKeys.map(k => k.pubkey.toString()));

    const tx = new Transaction();
    // Create X1X ATA if it doesn't exist (use cached value)
    if (!x1xAtaExists) {
      console.log("Adding X1X ATA creation instruction");
      tx.add(
        createAssociatedTokenAccountInstruction(
          walletPubkey,
          x1xAta,
          walletPubkey,
          x1xMint,
          TOKEN_PROGRAM_ID,
          ASSOCIATED_TOKEN_PROGRAM_ID
        )
      );
    }

    tx.add(
      new TransactionInstruction({
        programId,
        keys: ixKeys,
        data: ixData,
      })
    );

    tx.feePayer = walletPubkey;
    const { blockhash } = await connection.getLatestBlockhash();
    tx.recentBlockhash = blockhash;

    // Log all accounts for debugging
    console.log("Claim accounts:", {
      state: statePda.toString(),
      session: sessionPda.toString(),
      player: walletPubkey.toString(),
      agiMint: agiMint.toString(),
      agiFrom: agiAta.toString(),
      x1xMint: x1xMint.toString(),
      x1xTo: x1xAta.toString(),
      tokenProgram: TOKEN_PROGRAM_ID.toString(),
    });
    
    // Skip simulation and send directly (simulation can be unreliable in browser)
    console.log("Sending transaction...");
    
    showClaimingOverlay("Waiting for approval...", "Sign in your wallet");
    setStatus("Waiting for signature...");
    wallet.assertCurrentAccount?.();
    const signed = await wallet.signTransaction(tx);
    showClaimingOverlay("Sending to blockchain...", "Please wait...");
    setStatus("Sending transaction...");
    const sig = await connection.sendRawTransaction(signed.serialize(), {
      skipPreflight: true,
      preflightCommitment: "confirmed"
    });
    console.log("Claim tx sent:", sig);
    showClaimingOverlay("Confirming on chain...", "Almost done!");
    setStatus("Confirming transaction...");
    await connection.confirmTransaction(sig, "confirmed");
    console.log("Claim confirmed! TX:", sig);

    // Calculate actual minted amount based on claimed jumps
    const actualMinted = calcMintEstimate(claimJumps);
    console.log("Claimed", claimJumps, "jumps →", actualMinted.toFixed(1), "X1X");
    
    hideClaimingOverlay();
    pendingClaim = false;
    sessionActive = false;
    cachedSessionCheck = null; // Clear cache so next game re-checks
    x1xAtaExists = true; // ATA definitely exists now
    sessionCooldownUntil = Date.now() + 32000; // 32 sec cooldown (matches on-chain ~30s)
    
    // Update global stats after successful claim
    refreshGlobalStats();
    ui.claimBtn.disabled = true;
    ui.startBtn.disabled = false; // Re-enable start button
    showRewardNotification(actualMinted);
    showClaimSuccessStatus(actualMinted, sig);
  } catch (err) {
    console.error("Claim error:", err);
    console.error("Error logs:", err.logs);
    hideClaimingOverlay();
    const errMsg = err.message || "Unknown error";
    const logs = err.logs?.join("\n") || "";
    console.log("Full error:", errMsg, logs);
    
    if (errMsg.includes("User rejected") || errMsg.includes("rejected")) {
      showToast("Claim cancelled.");
      setStatus("Claim cancelled. Click Claim to try again.");
    } else if (errMsg.includes("InsufficientPlayTime") || logs.includes("InsufficientPlayTime")) {
      showToast("Claim rejected: not enough play time.");
      setStatus("Claim failed - play longer next time!");
    } else if (errMsg.includes("SessionAlreadyClaimed") || logs.includes("SessionAlreadyClaimed")) {
      showToast("Session already claimed. Start a new game.");
      setStatus("Already claimed! Start a new game.");
    } else if (errMsg.includes("NoActiveSession") || logs.includes("NoActiveSession")) {
      showToast("No active session. Start a new game first.");
      setStatus("No session. Start a new game first.");
    } else {
      showToast("Claim failed. Check console for details.");
      setStatus("Claim failed.");
    }
    ui.claimBtn.disabled = false; // Re-enable on error
    ui.startBtn.disabled = false;
  }
});

window.addEventListener("beforeunload", (e) => {
  if (pendingClaim) {
    e.preventDefault();
    e.returnValue = "";
  }
});

document.addEventListener(
  "pointerdown",
  () => {
    if (!audioUnlocked) primeAudio();
  },
  { once: true }
);
document.addEventListener(
  "touchstart",
  () => {
    if (!audioUnlocked) primeAudio();
  },
  { once: true, passive: true }
);

window.addEventListener("load", () => {
  // no blocking sound overlay
});

window.addEventListener("resize", resizeGame);
window.addEventListener("orientationchange", resizeGame);
window.visualViewport?.addEventListener("resize", resizeGame);
resizeGame();

if (TEST_MODE) {
  ui.connectBtn.textContent = "Test Mode";
  ui.connectBtn.disabled = true;
  ui.startBtn.disabled = false;
  if (ui.jumpBtn) ui.jumpBtn.disabled = false;
  setStatus("Test mode enabled. Tap to start.");
}

function refreshMobileWalletDetection() {
  if (TEST_MODE || wallet || !classifyMobilePortrait(window)) return;
  void detectWallet();
}

window.addEventListener("pageshow", refreshMobileWalletDetection);
window.addEventListener("focus", refreshMobileWalletDetection);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refreshMobileWalletDetection();
});
window.addEventListener("solana#initialized", refreshMobileWalletDetection);

setupBackpackButton();

ui.startBtn.disabled = true;
if (ui.jumpBtn) ui.jumpBtn.disabled = true;
initLeaderboard();
detectWallet();
if (!TEST_MODE) startGlobalStatsRefresh();
setStatus("Connect wallet to start.");

if (TEST_MODE) {
  ui.connectBtn.disabled = true;
  ui.startBtn.disabled = false;
  if (ui.jumpBtn) ui.jumpBtn.disabled = false;
  setStatus("Test mode: wallet not required.");
}

function updateDailyBanner(score) {
  const today = new Date().toISOString().slice(0, 10);
  const key = `x1_daily_${today}`;
  const best = Math.max(Number(localStorage.getItem(key) || 0), score || 0);
  localStorage.setItem(key, best.toString());
  ui.dailyBanner.textContent = `Daily High Score (${today}): ${best}`;
  ui.dailyBanner.classList.remove("hidden");
}

updateDailyBanner(0);
