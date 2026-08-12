import {
  Connection, PublicKey, Transaction, TransactionInstruction, SystemProgram,
} from "https://esm.sh/@solana/web3.js@1.95.2";
import {
  getAssociatedTokenAddress, getMint, getAccount,
  createAssociatedTokenAccountInstruction, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID,
} from "https://esm.sh/@solana/spl-token@0.4.3";
import { CONFIG } from "./config.js";

// ═══════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════
const TILE = 40;
const GRAVITY = 1800;
const JUMP_VEL = -650;
const MOVE_SPEED = 220;
const CLIMB_SPEED = 175;
const PLAYER_W = 28;
const PLAYER_H = 28; // Match actual pixel claw sprite height
const CORE_SIZE = 24;
const EXIT_W = 36;
const EXIT_H = 48;
// Fixed logical world resolution — game coords are always in these units
// The canvas may be larger (fullscreen) but we scale to fit via ctx.scale()
const BASE_W = 1280;
const BASE_H = 720;

// Wave timer: flat 60s per wave (resets each wave)
function getWaveTime(wave) { return Math.min(75 + Math.floor(wave / 5) * 10, 105); } // 75s base, +10s every 5 waves, cap 105s

// Wave N: burn N*10 AGI, mint N*100 X1X (on-chain claim_wave instruction)
function waveAgiBurn(wave) { return wave * 10; }
// Continue system — buy & burn AGI to resume at current wave
// Cost = wave × 0.01 — simple, linear, scales with progress only
let continueCount = 0;
function continueCost(wave) { return Math.round(wave * 0.01 * 100) / 100; }
function waveX1xMint(wave) { return wave * 100; }

// ═══════════════════════════════════════════════════════════════
// UI REFS
// ═══════════════════════════════════════════════════════════════
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const canvasWrap = document.querySelector(".canvas-wrap");
const TEST_MODE = new URLSearchParams(window.location.search).has("test");

// Space backgrounds — random each wave
const SPACE_BGS = [
  'space-bg-1.jpg','space-bg-2.jpg','space-bg-3.jpg','space-bg-4.jpg','space-bg-5.jpg',
  'space-bg-6.jpg','space-bg-7.jpg','space-bg-8.jpg','space-bg-9.jpg','space-bg-10.jpg',
  'space-bg-11.jpg','space-bg-12.jpg','space-bg-13.jpg','space-bg-14.jpg','space-bg-15.jpg',
  'space-bg-16.jpg','space-bg-17.jpg','space-bg-18.jpg','space-bg-19.jpg','space-bg-20.jpg',
];
function loadRandomSpaceBg() {
  // Swap preloaded next bg in immediately (no flicker), then preload another
  if (window._nextSpaceBg && window._nextSpaceBg.complete && window._nextSpaceBg.naturalWidth) {
    window._spaceBg = window._nextSpaceBg;
  } else {
    const src = SPACE_BGS[Math.floor(Math.random() * SPACE_BGS.length)];
    const img = new Image(); img.src = src;
    window._spaceBg = img;
  }
  // Preload next one in the background
  const nextSrc = SPACE_BGS[Math.floor(Math.random() * SPACE_BGS.length)];
  const nextImg = new Image(); nextImg.src = nextSrc;
  window._nextSpaceBg = nextImg;
}
loadRandomSpaceBg();

const ui = {
  connectBtn: document.getElementById("connect-btn"),
  walletPill: document.getElementById("wallet-pill"),
  walletAddress: document.getElementById("wallet-address"),
  backpackBtn: document.getElementById("backpack-btn"),
  backpackHint: document.getElementById("backpack-hint"),
  score: document.getElementById("score"),
  agiBurned: document.getElementById("agi-burned"),
  x1xMinted: document.getElementById("x1x-minted"),
  waveDisplay: document.getElementById("wave-display"),
  timerDisplay: document.getElementById("timer-display"),
  coreCount: document.getElementById("core-count"),
  startBtn: document.getElementById("start-btn"),
  claimBtn: document.getElementById("claim-btn"),
  continueBtn: document.getElementById("continue-btn"),
  status: document.getElementById("status"),
  overlay: document.getElementById("overlay"),
  overlayTitle: document.querySelector(".overlay-title"),
  overlaySubtitle: document.querySelector(".overlay-subtitle"),
  leaderboard: document.getElementById("leaderboard"),
  toast: document.getElementById("toast"),
  rewardNotify: document.getElementById("reward-notify"),
  claimingOverlay: document.getElementById("claiming-overlay"),
  hudOverlay: document.querySelector(".hud-overlay"),
  touchLeft: document.getElementById("touch-left"),
  touchRight: document.getElementById("touch-right"),
  touchJump: document.getElementById("touch-jump"),
  touchUp: document.getElementById("touch-up"),
  touchDown: document.getElementById("touch-down"),
};

if (!ctx.roundRect) {
  ctx.roundRect = function (x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    this.beginPath(); this.moveTo(x + rad, y);
    this.lineTo(x + w - rad, y); this.quadraticCurveTo(x + w, y, x + w, y + rad);
    this.lineTo(x + w, y + h - rad); this.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    this.lineTo(x + rad, y + h); this.quadraticCurveTo(x, y + h, x, y + h - rad);
    this.lineTo(x, y + rad); this.quadraticCurveTo(x, y, x + rad, y);
    this.closePath();
  };
}

// Load X1X coin image
const x1xImg = new Image();
x1xImg.src = "x1x-icon.png";
let x1xImgReady = false;
x1xImg.onload = () => { x1xImgReady = true; };

// ═══════════════════════════════════════════════════════════════
// AUDIO
// ═══════════════════════════════════════════════════════════════
let audioCtx = null;
let audioUnlocked = false;

function ensureAudio() { if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }

// ── TRANCE MUSIC ENGINE — 6 tracks, switches every 4 waves ──
let _musicOn = false;
let _musicLoop = null;
let _musicMuted = false;
let _currentTrackIdx = 0;
let _currentBar = 0;

function _masterOut() {
  if (!audioCtx._masterOut) {
    const comp = audioCtx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 6; comp.ratio.value = 4;
    comp.attack.value = 0.003; comp.release.value = 0.25;
    const mg = audioCtx.createGain(); mg.gain.value = 0.72;
    comp.connect(mg); mg.connect(audioCtx.destination);
    audioCtx._masterOut = comp;
    audioCtx._masterGain = mg;
  }
  return audioCtx._masterOut;
}

// ── Primitive sound builders ──
function _osc(t, freq, type, dur, vol, lpfHz = 0, pitchEnd = 0) {
  const o = audioCtx.createOscillator(); o.type = type; o.frequency.value = freq;
  if (pitchEnd) o.frequency.exponentialRampToValueAtTime(pitchEnd, t + dur * 0.4);
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  if (lpfHz) { const f = audioCtx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lpfHz;
    o.connect(f); f.connect(g); } else { o.connect(g); }
  g.connect(_masterOut()); o.start(t); o.stop(t + dur + 0.02);
}
function _noise(t, dur, vol, hpHz = 6000) {
  const buf = audioCtx.createBuffer(1, Math.ceil(audioCtx.sampleRate * dur), audioCtx.sampleRate);
  const d = buf.getChannelData(0); for (let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
  const s = audioCtx.createBufferSource(); s.buffer = buf;
  const f = audioCtx.createBiquadFilter(); f.type='highpass'; f.frequency.value=hpHz;
  const g = audioCtx.createGain(); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
  s.connect(f); f.connect(g); g.connect(_masterOut()); s.start(t); s.stop(t+dur+0.02);
}
function _pad(t, freqs, dur, vol = 0.035) {
  for (const f of freqs) for (const det of [-6,0,6]) {
    const o = audioCtx.createOscillator(); o.type='sawtooth'; o.frequency.value=f; o.detune.value=det;
    const lp = audioCtx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=1400;
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(vol,t+0.4);
    g.gain.setValueAtTime(vol,t+dur-0.4); g.gain.linearRampToValueAtTime(0,t+dur);
    o.connect(lp); lp.connect(g); g.connect(_masterOut()); o.start(t); o.stop(t+dur+0.05);
  }
}

// ── 6 TRACKS ──
// Each track: { bpm, name, bars(barStart, bar, track) }
const MUSIC_TRACKS = [

  // TRACK 1: "Quantum Drive" — Am, 138bpm, classic trance
  { bpm:138, name:'Quantum Drive', schedule(t,bar,s) {
    const chords=[[220,330,440],[174.6,261.6,349.2],[261.6,329.6,392],[196,293.7,392]];
    const bass=[55,43.65,65.4,49];
    const ch=chords[bar%4]; const bf=bass[bar%4];
    for(let b=0;b<4;b++) _osc(t+b*s,160,'sine',0.35,0.85,0,42); // kick
    for(let b=0;b<8;b++) _noise(t+b*s*0.5,b%2?0.16:0.04,b%2?0.14:0.09);
    [1,0,1,0,1,0,0,1].forEach((on,b)=>{ if(on) _osc(t+b*s*0.5,bf*(b>5?2:1),'sawtooth',s*0.45,0.3,700); });
    if(bar%2===0) _pad(t,ch,s*4);
    if(bar>=4) { const af=ch.map(f=>f*2); for(let b=0;b<16;b++) _osc(t+b*s*0.25,af[b%3],'square',s*0.18,0.07,2800); }
  }},

  // TRACK 2: "Dark Matter" — Dm, 142bpm, darker/harder
  { bpm:142, name:'Dark Matter', schedule(t,bar,s) {
    const chords=[[146.8,220,293.7],[130.8,196,261.6],[164.8,220,329.6],[155.6,233.1,311.1]];
    const bass=[36.7,32.7,41.2,38.9];
    const ch=chords[bar%4]; const bf=bass[bar%4];
    // Harder kick
    for(let b=0;b<4;b++) { _osc(t+b*s,200,'sine',0.04,1.0,0,35); _osc(t+b*s,80,'sine',0.28,0.7); }
    // Clap on 2 and 4
    for(let b=0;b<4;b++) if(b===1||b===3) _noise(t+b*s,0.12,0.22,3000);
    for(let b=0;b<8;b++) _noise(t+b*s*0.5,0.04,0.08);
    // Pulsing bass
    for(let b=0;b<4;b++) _osc(t+b*s,bf*2,'sawtooth',s*0.8,0.38,500);
    if(bar%2===0) _pad(t,ch,s*4,0.03);
    // Driving 16th arp in even bars
    if(bar%2===0&&bar>=2) { for(let b=0;b<16;b++) _osc(t+b*s*0.25,ch[b%3]*4,'square',s*0.14,0.06,2000); }
    // Sub bass wobble
    if(bar>=6) { for(let b=0;b<8;b++) _osc(t+b*s*0.5,bf,'sine',s*0.48,0.22); }
  }},

  // TRACK 3: "Neon Pulse" — Em, 136bpm, euphoric uplifting
  { bpm:136, name:'Neon Pulse', schedule(t,bar,s) {
    const chords=[[164.8,246.9,329.6],[196,293.7,392],[220,329.6,440],[261.6,392,523.3]];
    const bass=[41.2,49,55,65.4];
    const ch=chords[bar%4]; const bf=bass[bar%4];
    for(let b=0;b<4;b++) _osc(t+b*s,170,'sine',0.35,0.88,0,44);
    for(let b=0;b<8;b++) _noise(t+b*s*0.5,b%2?0.15:0.04,b%2?0.13:0.08);
    [1,0,0,1,1,0,1,0].forEach((on,b)=>{ if(on) _osc(t+b*s*0.5,bf*(b>4?2:1),'sawtooth',s*0.42,0.32,600); });
    if(bar%4===0) _pad(t,ch,s*4,0.045);
    // Euphoric lead — 8th note melody
    if(bar>=4) {
      const mel=[0,2,4,5,7,5,4,2]; // major-ish scale steps in semitones from root
      const root=ch[0]*2;
      mel.forEach((st,b)=>{ const f=root*Math.pow(2,st/12); _osc(t+b*s*0.5,f,'sawtooth',s*0.4,0.09,3500); });
    }
    // Riser every 8 bars
    if(bar%8===7) for(let b=0;b<32;b++) _osc(t+b*s*0.125,200+b*30,'sine',s*0.12,0.04);
  }},

  // TRACK 4: "Void Protocol" — Bm, 140bpm, deep hypnotic
  { bpm:140, name:'Void Protocol', schedule(t,bar,s) {
    const chords=[[123.5,185.0,246.9],[146.8,220,293.7],[110,164.8,220],[130.8,196,261.6]];
    const bass=[30.9,36.7,27.5,32.7];
    const ch=chords[bar%4]; const bf=bass[bar%4];
    for(let b=0;b<4;b++) { _osc(t+b*s,155,'sine',0.06,0.95,0,38); _osc(t+b*s+0.01,70,'sine',0.32,0.7); }
    for(let b=0;b<16;b++) if(b%4!==0) _noise(t+b*s*0.25,0.02,0.05,8000);
    // Deep rolling bass
    [1,1,0,1,0,1,1,0].forEach((on,b)=>{ if(on) _osc(t+b*s*0.5,bf*2,'sawtooth',s*0.5,0.35,400); });
    // Sub layer
    for(let b=0;b<2;b++) _osc(t+b*s*2,bf,'sine',s*2,0.28);
    if(bar%4===0) _pad(t,ch,s*4,0.025);
    // Hypnotic 16th arp
    if(bar>=2) { for(let b=0;b<16;b++) { const f=ch[b%3]*3; _osc(t+b*s*0.25,f,'triangle',s*0.2,0.05,4000); } }
    // Atmospheric lead every 4 bars
    if(bar%4===2) { const mel=[0,3,5,7,10,7,5,3]; const r=ch[1];
      mel.forEach((st,b)=>_osc(t+b*s*0.5,r*Math.pow(2,st/12),'sine',s*0.6,0.06)); }
  }},

  // TRACK 5: "Solar Storm" — F#m, 144bpm, fast aggressive peak hour
  { bpm:144, name:'Solar Storm', schedule(t,bar,s) {
    const chords=[[185.0,277.2,370],[220,329.6,440],[246.9,370,493.9],[207.7,311.1,415.3]];
    const bass=[46.2,55,61.7,51.9];
    const ch=chords[bar%4]; const bf=bass[bar%4];
    // Double kick
    for(let b=0;b<4;b++) { _osc(t+b*s,190,'sine',0.04,1.0,0,45); if(b%2===0) _osc(t+b*s+s*0.5,150,'sine',0.04,0.7,0,40); }
    for(let b=0;b<8;b++) _noise(t+b*s*0.5,0.03,0.12,9000);
    if(bar%2===0) _noise(t+s,0.1,0.25,2000); // snare
    [1,1,0,1,1,0,1,1].forEach((on,b)=>{ if(on) _osc(t+b*s*0.5,bf*2,'sawtooth',s*0.35,0.32,800); });
    if(bar%2===0) _pad(t,ch,s*4,0.03);
    // Fast acid line
    const acid=[0,3,0,5,7,5,3,7,0,3,5,0,7,3,5,7];
    if(bar>=2) acid.forEach((st,b)=>{ const f=bf*4*Math.pow(2,st/12);
      _osc(t+b*s*0.25,f,'sawtooth',s*0.2,0.1,1200+Math.sin(b)*400); });
    // Scream synth lead
    if(bar>=8) { const mel=[0,4,7,11,12,11,7,4]; const r=ch[0]*4;
      mel.forEach((st,b)=>_osc(t+b*s*0.5,r*Math.pow(2,st/12),'sawtooth',s*0.35,0.12,4500)); }
  }},

  // TRACK 6: "Quantum Drift" — C, 132bpm, melodic dreamy
  { bpm:132, name:'Quantum Drift', schedule(t,bar,s) {
    const chords=[[261.6,329.6,392],[220,261.6,329.6],[196,261.6,311.1],[174.6,220,261.6]];
    const bass=[65.4,55,49,43.7];
    const ch=chords[bar%4]; const bf=bass[bar%4];
    for(let b=0;b<4;b++) _osc(t+b*s,150,'sine',0.38,0.8,0,40);
    for(let b=0;b<8;b++) _noise(t+b*s*0.5,b%2?0.2:0.05,b%2?0.1:0.07,6500);
    [1,0,1,0,0,1,0,1].forEach((on,b)=>{ if(on) _osc(t+b*s*0.5,bf*(b>4?2:1),'sawtooth',s*0.5,0.28,500); });
    if(bar%2===0) _pad(t,ch,s*4,0.05); // lush pads
    // Dreamy piano-like melody
    if(bar>=4) {
      const mel=[0,2,4,7,9,7,4,2,0,4,7,9,12,9,7,4];
      const r=ch[0]*2;
      mel.forEach((st,b)=>_osc(t+b*s*0.25,r*Math.pow(2,st/12),'triangle',s*0.55,0.07,5000));
    }
    // Shimmer high arp
    if(bar>=8) { for(let b=0;b<16;b++) _osc(t+b*s*0.25,ch[b%3]*8,'sine',s*0.15,0.04); }
  }},
];

function _scheduleBar(t, bar) {
  const track = MUSIC_TRACKS[_currentTrackIdx];
  const s = 60 / track.bpm;
  track.schedule(t, bar, s);
}

function startMusic(trackIdx = -1) {
  if (_musicOn) return;
  _musicOn = true;
  ensureAudio();
  if (trackIdx >= 0) _currentTrackIdx = trackIdx;
  _currentBar = 0;
  const barDur = () => (60 / MUSIC_TRACKS[_currentTrackIdx].bpm) * 4;
  let nextBar = audioCtx.currentTime + 0.1;

  function tick() {
    if (!_musicOn) return;
    while (nextBar < audioCtx.currentTime + barDur() * 2) {
      _scheduleBar(nextBar, _currentBar);
      _currentBar++;
      nextBar += barDur();
    }
    _musicLoop = setTimeout(tick, barDur() * 500);
  }
  tick();
}

function stopMusic() {
  _musicOn = false;
  if (_musicLoop) { clearTimeout(_musicLoop); _musicLoop = null; }
}

function switchTrack(idx) {
  stopMusic();
  _currentTrackIdx = idx % MUSIC_TRACKS.length;
  setTimeout(() => { if (!_musicMuted) startMusic(); }, 200);
}

function toggleMusic() {
  _musicMuted = !_musicMuted;
  if (audioCtx && audioCtx._masterGain) {
    audioCtx._masterGain.gain.setTargetAtTime(_musicMuted ? 0 : 0.72, audioCtx.currentTime, 0.08);
  }
  return _musicMuted;
}
// ─────────────────────────────────────────────────────────────
async function unlockAudio() {
  ensureAudio(); if (!audioCtx) return;
  if (audioCtx.state !== "running") try { await audioCtx.resume(); } catch {}
  try { const o = audioCtx.createOscillator(); const g = audioCtx.createGain(); g.gain.value = 0.0001; o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + 0.01); } catch {}
  audioUnlocked = audioCtx.state === "running";
}
function tone(f, d, type = "sine", v = 0.06) {
  if (!audioCtx || audioCtx.state !== "running") return;
  const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(v, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + d);
  o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + d);
}
function sfxJump() {
  // Rising sweep — satisfying hop
  tone(250, 0.08, "square", 0.05);
  tone(320, 0.06, "triangle", 0.04);
  setTimeout(() => tone(400, 0.06, "square", 0.03), 30);
  setTimeout(() => tone(500, 0.05, "sine", 0.02), 50);
}
function sfxCollect() {
  // Sparkly coin collect — arpeggio with shimmer
  tone(880, 0.06, "sine", 0.07);
  tone(880, 0.06, "triangle", 0.04);
  setTimeout(() => { tone(1100, 0.06, "sine", 0.06); tone(1100, 0.05, "triangle", 0.03); }, 50);
  setTimeout(() => { tone(1320, 0.08, "sine", 0.05); tone(1320, 0.08, "triangle", 0.03); }, 100);
  setTimeout(() => tone(1760, 0.12, "sine", 0.04), 150);
}
function sfxDeath() {
  // Deep rumble + descending tones
  tone(200, 0.15, "sawtooth", 0.08);
  tone(150, 0.2, "square", 0.05);
  setTimeout(() => { tone(130, 0.2, "sawtooth", 0.06); tone(80, 0.25, "square", 0.04); }, 80);
  setTimeout(() => { tone(70, 0.3, "sawtooth", 0.05); tone(40, 0.4, "square", 0.03); }, 180);
  setTimeout(() => tone(30, 0.5, "sawtooth", 0.03), 300);
}
function sfxWaveComplete() {
  // Triumphant fanfare — layered arpeggio
  tone(523, 0.1, "square", 0.06); tone(523, 0.1, "triangle", 0.03);
  setTimeout(() => { tone(659, 0.1, "square", 0.05); tone(659, 0.1, "triangle", 0.03); }, 80);
  setTimeout(() => { tone(784, 0.1, "square", 0.05); tone(784, 0.1, "triangle", 0.03); }, 160);
  setTimeout(() => { tone(1047, 0.15, "square", 0.06); tone(1047, 0.15, "triangle", 0.04); tone(784, 0.15, "sine", 0.03); }, 240);
  setTimeout(() => { tone(1319, 0.25, "triangle", 0.07); tone(1047, 0.25, "sine", 0.04); }, 360);
}
function sfxWaveStart() {
  // Alert chime — ascending two-note
  tone(330, 0.08, "triangle", 0.05); tone(330, 0.08, "square", 0.02);
  setTimeout(() => { tone(440, 0.1, "triangle", 0.06); tone(440, 0.1, "sine", 0.03); }, 70);
  setTimeout(() => tone(550, 0.12, "triangle", 0.04), 140);
}
function sfxExitOpen() {
  // Magical unlock — rising shimmer
  tone(400, 0.06, "sine", 0.05); tone(400, 0.06, "triangle", 0.03);
  setTimeout(() => { tone(600, 0.08, "sine", 0.05); tone(500, 0.08, "triangle", 0.03); }, 50);
  setTimeout(() => { tone(800, 0.1, "sine", 0.06); tone(700, 0.1, "triangle", 0.03); }, 100);
  setTimeout(() => tone(1000, 0.15, "sine", 0.05), 160);
}
function sfxClimb() {
  // Subtle creak — randomized pitch
  tone(180 + Math.random() * 80, 0.04, "triangle", 0.02);
  tone(140 + Math.random() * 40, 0.03, "sine", 0.01);
}

// ═══════════════════════════════════════════════════════════════
// GAME STATE
// ═══════════════════════════════════════════════════════════════
const game = {
  phase: "menu",
  wave: 1,
  timer: 0,          // Current wave timer
  totalTime: 0,      // Total play time
  score: 0,
  totalAgiBurned: 0,
  totalX1xMinted: 0,
  level: null,
  player: { x: 0, y: 0, vx: 0, vy: 0, grounded: false, onLadder: false, facingRight: true },
  keys: { left: false, right: false, up: false, down: false, jumpJustPressed: false },
  dropThrough: 0,
  shake: 0,
  effects: [],
  waveAnnounce: { text: "", alpha: 0, timer: 0 },
  climbSoundTimer: 0,
  sessionStarted: false, // Track if on-chain session is active
};

// ═══════════════════════════════════════════════════════════════
// LEVEL GENERATION — Single-screen, floors + ladders
// ═══════════════════════════════════════════════════════════════

function generateLevel(wave) {
  // Grid dimensions based on logical world size (always fixed regardless of canvas resolution)
  const W = BASE_W;
  const H = BASE_H;
  const cols = Math.floor(W / TILE);
  const rows = Math.floor(H / TILE);
  const diffTier = Math.floor((wave - 1) / 2);
  
  // Number of floors (including ground) — scales slower
  const numFloors = Math.min(3 + Math.floor(wave / 5), 6);
  const numCores = 3 + Math.floor(wave / 5);
  // Enemies scale slower — max 4, ramp gently
  const numEnemies = Math.min(1 + Math.floor(wave / 5), 4);
  
  const platforms = []; // {x, y, w, h, isGround}
  const ladders = [];   // {x, y, h} (tile-aligned)
  const cores = [];      // {x, y, collected, bobOffset}
  const enemies = [];    // {x, y, ...}
  
  // === BUILD FLOORS ===
  // Distribute floors vertically, leaving space for HUD at top
  const topMargin = 2 * TILE; // Leave room for canvas HUD
  const bottomY = (rows - 1) * TILE; // Ground floor
  const floorYs = [bottomY]; // Ground is always a floor
  
  const floorSpacing = Math.floor((bottomY - topMargin) / (numFloors - 1));
  for (let i = 1; i < numFloors; i++) {
    floorYs.push(bottomY - i * floorSpacing);
  }
  
  // Each floor is a series of platform segments with gaps
  const floorSegments = []; // Array of arrays: floorSegments[floorIdx] = [{x, w}]
  
  for (let fi = 0; fi < floorYs.length; fi++) {
    const fy = floorYs[fi];
    const isGround = fi === 0;
    const segs = [];
    
    if (isGround) {
      // Ground floor: mostly solid, maybe 1-2 gaps at higher waves
      const numGaps = Math.min(Math.floor(wave / 6), 2);
      let sx = 0;
      const gapPositions = [];
      for (let g = 0; g < numGaps; g++) {
        gapPositions.push(3 + Math.floor(Math.random() * (cols - 6)));
      }
      gapPositions.sort((a, b) => a - b);
      
      let segStartCol = 0;
      for (const gapCol of gapPositions) {
        if (gapCol > segStartCol + 1) {
          const pw = (gapCol - segStartCol) * TILE;
          segs.push({ x: segStartCol * TILE, w: pw });
          platforms.push({ x: segStartCol * TILE, y: fy, w: pw, h: TILE, isGround: true });
        }
        segStartCol = gapCol + 2; // 2-tile gap
      }
      if (segStartCol < cols) {
        const pw = (cols - segStartCol) * TILE;
        segs.push({ x: segStartCol * TILE, w: pw });
        platforms.push({ x: segStartCol * TILE, y: fy, w: pw, h: TILE, isGround: true });
      }
    } else {
      // Upper floors: 2-4 segments with gaps between them
      const numSegs = 2 + Math.floor(Math.random() * 2);
      const totalGapTiles = numSegs + 1; // gaps at edges and between segments
      const availTiles = cols - totalGapTiles;
      const segWidths = [];
      let remaining = availTiles;
      for (let s = 0; s < numSegs; s++) {
        const minW = 3;
        const maxW = Math.min(remaining - (numSegs - s - 1) * minW, Math.floor(cols / numSegs) + 2);
        const sw = minW + Math.floor(Math.random() * (maxW - minW + 1));
        segWidths.push(sw);
        remaining -= sw;
      }
      
      let cx = 1 + Math.floor(Math.random() * 2); // Start offset
      for (const sw of segWidths) {
        const px = cx * TILE;
        const pw = sw * TILE;
        // Clamp platform to screen bounds
        if (px + pw > W - TILE) break; // Don't place if it would go off-screen
        segs.push({ x: px, w: pw });
        platforms.push({ x: px, y: fy, w: pw, h: 12, isGround: false });
        cx += sw + 2 + Math.floor(Math.random() * 2); // Gap of 2-3 tiles
      }
    }
    
    floorSegments.push(segs);
  }
  
  // === BUILD LADDERS ===
  // Connect each floor to the one above it with 2-3 ladders
  for (let fi = 0; fi < floorYs.length - 1; fi++) {
    const bottomFloorY = floorYs[fi];
    const topFloorY = floorYs[fi + 1];
    const ladderH = bottomFloorY - topFloorY;
    
    const bottomSegs = floorSegments[fi];
    const topSegs = floorSegments[fi + 1];
    
    // Find valid ladder positions: must be on both a bottom and top segment
    const validCols = [];
    for (let c = 1; c < cols - 1; c++) {
      const lx = c * TILE;
      const onBottom = bottomSegs.some(s => lx >= s.x && lx + TILE <= s.x + s.w);
      const onTop = topSegs.some(s => lx >= s.x && lx + TILE <= s.x + s.w);
      if (onBottom && onTop) validCols.push(c);
    }
    
    // If no valid overlap, force a platform extension on the top floor
    if (validCols.length === 0) {
      // Pick a spot on the bottom floor and extend/create a top platform there
      if (bottomSegs.length > 0) {
        const bs = bottomSegs[Math.floor(Math.random() * bottomSegs.length)];
        const lc = Math.floor((bs.x + bs.w / 2) / TILE);
        const px = (lc - 1) * TILE;
        const pw = 3 * TILE;
        topSegs.push({ x: px, w: pw });
        const clampedPx = Math.max(0, Math.min(px, W - pw));
        platforms.push({ x: clampedPx, y: topFloorY, w: pw, h: 12, isGround: false });
        validCols.push(lc);
      }
    }
    
    // Place 2-3 ladders at random valid positions
    const numLadders = Math.min(2 + Math.floor(Math.random() * 2), validCols.length);
    const shuffled = validCols.sort(() => Math.random() - 0.5);
    for (let li = 0; li < numLadders; li++) {
      const lc = shuffled[li];
      ladders.push({
        x: lc * TILE,
        y: topFloorY,
        w: TILE,
        h: ladderH,
      });
    }
  }
  
  // === PLACE CORES ===
  // Spread across all floors — ensure every core is visible and on a platform
  const allPlatforms = platforms.filter(p => p.w >= 2 * TILE);
  
  // Keep placing until we have enough valid cores
  let attempts = 0;
  while (cores.length < numCores && attempts < numCores * 10) {
    attempts++;
    const p = allPlatforms[Math.floor(Math.random() * allPlatforms.length)];
    
    // Place core above the platform, clamped to screen
    const margin = Math.min(TILE, p.w * 0.2);
    let cx = p.x + margin + Math.random() * Math.max(1, p.w - margin * 2);
    let cy = p.y - CORE_SIZE - 2;
    
    // Clamp to fully visible area
    cx = Math.max(CORE_SIZE, Math.min(cx, W - CORE_SIZE));
    cy = Math.max(TILE * 2, Math.min(cy, bottomY - CORE_SIZE));
    
    // Don't place too close to existing cores
    const tooClose = cores.some(c => Math.abs(c.x - cx) < CORE_SIZE * 1.5 && Math.abs(c.y - cy) < CORE_SIZE * 1.5);
    if (tooClose) continue;
    
    // Don't place inside another platform
    const insidePlat = platforms.some(pl => pl !== p && cx > pl.x && cx < pl.x + pl.w && cy > pl.y - 4 && cy < pl.y + pl.h + 4);
    if (insidePlat) continue;
    
    cores.push({ x: cx, y: cy, collected: false, bobOffset: Math.random() * Math.PI * 2 });
  }
  
  // Emergency fallback: if still not enough, force-place on ground platforms
  while (cores.length < numCores) {
    const gp = platforms.filter(p => p.isGround)[0] || platforms[0];
    const cx = gp.x + TILE * 2 + cores.length * TILE * 3;
    const cy = gp.y - CORE_SIZE - 2;
    cores.push({ x: Math.min(cx, gp.x + gp.w - TILE), y: cy, collected: false, bobOffset: Math.random() * Math.PI * 2 });
  }
  
  // === PLACE EXIT ===
  // Put exit on the highest floor
  const topFloor = platforms.filter(p => !p.isGround).sort((a, b) => a.y - b.y)[0] || platforms[0];
  const exit = {
    x: topFloor.x + topFloor.w / 2 - EXIT_W / 2,
    y: topFloor.y - EXIT_H,
    w: EXIT_W,
    h: EXIT_H,
    active: false,
  };
  
  // === PLACE ENEMIES ===
  // Enemies patrol on platforms — never within 4 tiles of player start
  const groundPlat = platforms.find(p => p.isGround);
  const startX = groundPlat ? groundPlat.x + TILE * 2 : TILE * 2;
  const startY = (groundPlat ? groundPlat.y : bottomY) - PLAYER_H;
  const SAFE_DIST = TILE * 4;
  const enemyPlats = platforms.filter(p => p.w >= 3 * TILE).sort(() => Math.random() - 0.5);
  for (let i = 0; i < numEnemies && i < enemyPlats.length; i++) {
    const p = enemyPlats[i];
    let ex = p.x + p.w / 2;
    let ey = p.y - 30;
    // Skip this platform if too close to player spawn
    if (Math.abs(ex - startX) < SAFE_DIST && Math.abs(ey - startY) < SAFE_DIST) continue;
    const speed = 40 + wave * 3 + Math.random() * 12; // Gentler scaling — playable past wave 15
    enemies.push({
      x: ex,
      y: ey,
      w: 26, h: 26,
      speed,
      dir: Math.random() < 0.5 ? 1 : -1,
      patrolLeft: p.x + 10,
      patrolRight: p.x + p.w - 10,
      kind: Math.random() < 0.4 ? "orb" : "cube",
      bobOffset: Math.random() * Math.PI * 2,
      onLadder: false,
      ladderTarget: null,
      chaseTimer: 0,
      currentPlatform: p,
    });
  }
  
  // Player start uses startX/startY computed above (enemy placement section)
  
  return { platforms, ladders, cores, enemies, exit, startX, startY, groundY: bottomY };
}

function shuffleArray(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ═══════════════════════════════════════════════════════════════
// WALLET & BLOCKCHAIN (kept from original)
// ═══════════════════════════════════════════════════════════════
let wallet = null;
let connection = new Connection(CONFIG.rpcUrl, { commitment: "confirmed", confirmTransactionInitialTimeout: 45000 });
let agiDecimals = 9, agiTokenProgram = null, agiAta = null, x1xAta = null;
let statePda = null, sessionPda = null, sessionBump = null;
let sessionActive = false, startingGame = false, cachedSessionCheck = null, x1xAtaExists = false;

function getProvider() {
  // X1 Wallet extension (official) — injects as window.x1wallet or window.x1 or window.solana with isX1
  if (window.x1wallet) return window.x1wallet;
  if (window.x1) return window.x1;
  // Backpack — also X1 compatible
  if (window.backpack?.x1) return window.backpack.x1;
  if (window.backpack?.solana) return window.backpack.solana;
  if (window.backpack) return window.backpack;
  // window.solana: could be X1 Wallet, Phantom, or others
  // X1 Wallet identifies itself; Phantom sets isPhantom = true
  if (window.solana && !window.solana.isPhantom) return window.solana; // X1 Wallet or compatible
  if (window.solana) return window.solana; // Phantom — we'll warn below
  return null;
}

function isPhantomOnly() {
  // True only if Phantom is the only wallet and no X1-native wallet present
  return !window.x1wallet && !window.x1 && !window.backpack &&
         window.solana?.isPhantom === true;
}

function showWalletBanner() {
  const b = document.getElementById("wallet-install-banner");
  if (b) b.style.display = "flex";
}
function showToast(t) { if (!ui.toast) return; ui.toast.textContent = t; ui.toast.classList.remove("hidden"); setTimeout(() => ui.toast.classList.add("hidden"), 2500); }
function showRewardNotification(a) { if (!ui.rewardNotify) return; ui.rewardNotify.textContent = `✓ ${a.toFixed(1)} X1X Claimed!`; ui.rewardNotify.classList.remove("hidden","fade-out"); setTimeout(() => { ui.rewardNotify.classList.add("fade-out"); setTimeout(() => ui.rewardNotify.classList.add("hidden"), 500); }, 2000); }
function showClaimingOverlay(m = "Claiming rewards...", s = "Approve in your wallet") { const el = ui.claimingOverlay; if (!el) return; const t = el.querySelector(".claiming-text"), sb = el.querySelector(".claiming-subtext"); if (t) t.textContent = m; if (sb) sb.textContent = s; el.classList.remove("hidden"); }
function hideClaimingOverlay() { ui.claimingOverlay?.classList.add("hidden"); }
function setStatus(t) { if (ui.status) ui.status.textContent = t; }
function formatAddress(a) { return a ? `${a.slice(0,4)}...${a.slice(-4)}` : "—"; }

function detectWallet() {
  setTimeout(() => {
    const p = getProvider();
    if (p) {
      if (isPhantomOnly()) {
        ui.walletPill.textContent = "Phantom detected (not X1 compatible)";
        ui.walletPill.style.color = "#f59e0b";
        setStatus("⚠️ Phantom doesn't support X1 — install X1 Wallet or Backpack above");
        showWalletBanner();
        return;
      }
      ui.walletPill.textContent = "Wallet: detected ✓";
      ui.walletPill.style.color = "#16a34a";
      if (p.publicKey) {
        wallet = p;
        window._walletAddress = p.publicKey.toString();
        ui.walletAddress.textContent = formatAddress(p.publicKey.toString());
        ui.connectBtn.textContent = "Connected";
        ui.connectBtn.disabled = true;
        ui.startBtn.disabled = false;
        loadMintInfo(); loadProgramState();
        setStatus("Ready! Press Start Game.");
      }
    } else {
      ui.walletPill.textContent = "No wallet detected";
      ui.walletPill.style.color = "#dc2626";
      setStatus("Install X1 Wallet or Backpack to play");
      showWalletBanner();
    }
  }, 500);
}

async function connectWallet() {
  const p = getProvider();
  if (!p) {
    showToast("No X1 wallet detected. Install Backpack wallet.");
    setStatus("⚠️ Install Backpack wallet to play on X1.");
    return;
  }
  // Warn if Phantom is the only wallet — it won't work on X1
  if (isPhantomOnly()) {
    showToast("Phantom doesn't support X1 — install X1 Wallet or Backpack.");
    setStatus("⚠️ Phantom not supported — install X1 Wallet or Backpack above");
    ui.walletPill.textContent = "Phantom (not X1 compatible)";
    ui.walletPill.style.color = "#f59e0b";
    showWalletBanner();
    return;
  }
  try {
    setStatus("Connecting...");
    if (p.connect) await p.connect(); else if (p.request) await p.request({ method: "connect" });
    if (!p.publicKey) { showToast("Could not get wallet address."); return; }
    wallet = p;
    window._walletAddress = p.publicKey.toString();
    ui.walletAddress.textContent = formatAddress(p.publicKey.toString());
    ui.walletPill.textContent = "Wallet: connected ✓";
    ui.walletPill.style.color = "#16a34a";
    ui.connectBtn.textContent = "Connected";
    ui.connectBtn.disabled = true;
    ui.startBtn.disabled = false;
    setStatus("Loading..."); await loadMintInfo(); await loadProgramState(); setStatus("Ready! Press Start Game.");
  } catch (e) { console.error(e); showToast("Connect failed: " + (e.message || "")); }
}

async function loadMintInfo() {
  try { if (!wallet?.publicKey) return;
    const wk = wallet.publicKey instanceof PublicKey ? wallet.publicKey : new PublicKey(wallet.publicKey.toString());
    const mk = new PublicKey(CONFIG.agiMint); const info = await connection.getAccountInfo(mk); if (!info) return;
    agiTokenProgram = info.owner; const mint = await getMint(connection, mk, "confirmed", agiTokenProgram); agiDecimals = mint.decimals;
    agiAta = await getAssociatedTokenAddress(mk, wk, false, agiTokenProgram);
    try { await getAccount(connection, agiAta, "confirmed", agiTokenProgram); } catch { showToast("⚠️ No AGI tokens in wallet — you need AGI to play. Get AGI at xdex.x1.xyz"); }
  } catch (e) { console.error("loadMintInfo:", e); }
}

async function loadProgramState() {
  try { if (!CONFIG.gameProgramId || !CONFIG.x1xMint || !wallet?.publicKey) return;
    const wk = wallet.publicKey instanceof PublicKey ? wallet.publicKey : new PublicKey(wallet.publicKey.toString());
    const pid = new PublicKey(CONFIG.gameProgramId), am = new PublicKey(CONFIG.agiMint), xm = new PublicKey(CONFIG.x1xMint);
    [statePda] = PublicKey.findProgramAddressSync([new TextEncoder().encode("state"), am.toBuffer(), xm.toBuffer()], pid);
    [sessionPda, sessionBump] = PublicKey.findProgramAddressSync([new TextEncoder().encode("session"), statePda.toBuffer(), wk.toBuffer()], pid);
    x1xAta = await getAssociatedTokenAddress(xm, wk, false, TOKEN_PROGRAM_ID);
    try { await getAccount(connection, x1xAta, "confirmed", TOKEN_PROGRAM_ID); x1xAtaExists = true; } catch { x1xAtaExists = false; }
    cachedSessionCheck = await checkSession(); updateGlobalStats();
  } catch (e) { console.error("loadProgramState:", e); }
}

// Poll getSignatureStatuses instead of confirmTransaction (X1 RPC hangs on confirmTransaction)
async function pollTxConfirm(sig, { timeoutMs = 45000, intervalMs = 2000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await connection.getSignatureStatuses([sig], { searchTransactionHistory: true });
      const status = resp?.value?.[0];
      if (status) {
        if (status.err) throw new Error("TX failed on-chain: " + JSON.stringify(status.err));
        if (status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized") return status;
      }
    } catch (e) { if (e.message?.startsWith("TX failed")) throw e; }
    await new Promise(r => setTimeout(r, intervalMs));
  }
  // Timed out — TX may still confirm, treat as success to avoid false failures
  console.warn("[Runner] pollTxConfirm timed out for", sig, "— assuming landed");
  return { confirmationStatus: "processed" };
}

async function checkSession() {
  if (!sessionPda) return null;
  try { const i = await connection.getAccountInfo(sessionPda); if (i?.data.length > 0) return { exists: true, claimed: i.data[8+32+8+8] === 1 }; } catch {}
  return null;
}

async function startSessionOnChain() {
  if (CONFIG.mode === "mock" || !CONFIG.gameProgramId) { sessionActive = true; return true; }
  try { if (!statePda || !sessionPda) { sessionActive = true; return true; }
    const wk = wallet.publicKey instanceof PublicKey ? wallet.publicKey : new PublicKey(wallet.publicKey.toString());
    const tx = new Transaction(); tx.add(new TransactionInstruction({ programId: new PublicKey(CONFIG.gameProgramId),
      keys: [{ pubkey: statePda, isSigner: false, isWritable: false }, { pubkey: sessionPda, isSigner: false, isWritable: true }, { pubkey: wk, isSigner: true, isWritable: true }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }],
      data: new Uint8Array([23, 227, 111, 142, 212, 230, 3, 175]) }));
    tx.feePayer = wk; const { blockhash } = await connection.getLatestBlockhash("processed"); tx.recentBlockhash = blockhash;
    const s = await signWithWallet(tx); const sig = await connection.sendRawTransaction(s.serialize(), { skipPreflight: true });
    console.log("[Runner] Session TX submitted:", sig);
    // MUST confirm before gameplay — if start_session doesn't land, claim_wave will fail with 6006
    try {
      await pollTxConfirm(sig, { timeoutMs: 20000, intervalMs: 1500 });
      console.log("[Runner] Session TX confirmed:", sig);
    } catch (ce) {
      // If TX failed on-chain (e.g. cooldown), propagate so retry logic kicks in
      if (ce.message?.startsWith("TX failed")) throw ce;
      // Timeout is OK — pollTxConfirm already assumes success on timeout
      console.warn("[Runner] Session confirm timeout, proceeding:", ce.message);
    }
    sessionActive = true; return true;
  } catch (e) { console.error("Session:", e); if (e.message?.includes("already in use")) { sessionActive = true; return true; } if (e.message?.includes("rejected")) return false; if (e.message?.startsWith("TX failed")) throw e; sessionActive = true; return true; }
}

// claim(jumps) - original MoltRunner
async function buildClaimIxData(j) { const d = new Uint8Array(16); d.set([62,198,214,193,213,159,108,210], 0); let n = BigInt(j); for (let i = 0; i < 8; i++) { d[8+i] = Number(n & 0xffn); n >>= 8n; } return d; }
// claim_wave(wave) - MoltRunner Reloaded
function buildClaimWaveIxData(wave) { const d = new Uint8Array(16); d.set([97,0,71,158,129,15,24,136], 0); let n = BigInt(wave); for (let i = 0; i < 8; i++) { d[8+i] = Number(n & 0xffn); n >>= 8n; } return d; }

const gse = { totalBurned: document.getElementById("total-burned"), totalMinted: document.getElementById("total-minted"), x1xSupply: document.getElementById("x1x-supply") };
async function updateGlobalStats() {
  if (!statePda || CONFIG.mode === "mock") return;
  try { const si = await connection.getAccountInfo(statePda); if (si?.data.length > 0) { const tb = si.data.readBigUInt64LE(8+32*3+8*5), tm = si.data.readBigUInt64LE(8+32*3+8*6); if (gse.totalBurned) gse.totalBurned.textContent = (Number(tb)/1e9).toLocaleString(undefined,{maximumFractionDigits:1}); if (gse.totalMinted) gse.totalMinted.textContent = (Number(tm)/1e9).toLocaleString(undefined,{maximumFractionDigits:1}); }
    const xm = new PublicKey(CONFIG.x1xMint); const mi = await getMint(connection, xm); if (gse.x1xSupply) gse.x1xSupply.textContent = (Number(mi.supply)/1e9).toLocaleString(undefined,{maximumFractionDigits:1});
  } catch {}
}

// ═══════════════════════════════════════════════════════════════
// GAME FLOW
// ═══════════════════════════════════════════════════════════════

function getRewardEstimate() {
  return { agi: waveAgiBurn(game.wave), x1x: waveX1xMint(game.wave) };
}

function resetToMenu() {
  game.phase = "menu"; game.wave = 1; game.timer = 0; game.totalTime = 0; game.score = 0;
  game.totalAgiBurned = 0; game.totalX1xMinted = 0; game.level = null; game.effects = []; game.shake = 0;
  game.sessionStarted = false;
  ui.overlay.classList.remove("hidden"); ui.overlayTitle.textContent = "MoltRunner Reloaded"; ui.overlaySubtitle.textContent = "Collect all X1X cores · Climb · Reach the exit";
  ui.claimBtn.disabled = true; ui.startBtn.disabled = !wallet && !TEST_MODE; ui.startBtn.textContent = "Start Game";
  setStatus(wallet || TEST_MODE ? "Ready! Press Start Game." : "Connect wallet to start."); updateHUD();
}

function startWave() {
  loadRandomSpaceBg(); // new random space background each wave
  // Start or switch track: new track every 4 waves, random pick (no repeat)
  if (!_musicOn && audioUnlocked) {
    startMusic(Math.floor(Math.random() * MUSIC_TRACKS.length));
  } else if (audioUnlocked && game.wave > 1 && (game.wave - 1) % 4 === 0) {
    let next; do { next = Math.floor(Math.random() * MUSIC_TRACKS.length); } while (next === _currentTrackIdx);
    switchTrack(next);
    showToast(`🎵 ${MUSIC_TRACKS[next].name}`);
  }
  game.level = generateLevel(game.wave);
  game.phase = "playing"; game.timer = 0; game.effects = []; game.shake = 0;
  game.player.x = game.level.startX; game.player.y = game.level.startY;
  game.player.vx = 0; game.player.vy = 0; game.player.grounded = false; game.player.onLadder = false; game.player.facingRight = true;
  game.waveAnnounce = { text: `WAVE ${game.wave}`, alpha: 1, timer: 2.5 };
  ui.overlay.classList.add("hidden"); ui.claimBtn.disabled = true;
  sfxWaveStart(); setStatus(`Wave ${game.wave} — ${waveAgiBurn(game.wave)} AGI → ${waveX1xMint(game.wave)} X1X`); updateHUD();
}

async function beginGame() {
  if (startingGame) return; if (!wallet && !TEST_MODE) { showToast("Connect wallet first."); return; }
  startingGame = true; unlockAudio();
  
  // Only start on-chain session at Wave 1 (claim_wave keeps session active between waves)
  if (!game.sessionStarted && wallet && CONFIG.mode !== "mock" && CONFIG.gameProgramId) {
    // Pre-flight XNT check before any wallet popup
    try {
      const wk2 = wallet.publicKey instanceof PublicKey ? wallet.publicKey : new PublicKey(wallet.publicKey.toString());
      const bal = await connection.getBalance(wk2);
      const xnt = bal / 1e9;
      if (bal < 1_000_000) {
        showToast(`⚠️ Not enough XNT for fees! You have ${xnt.toFixed(4)} XNT — need at least 0.001 XNT. Get XNT at xdex.x1.xyz`);
        setStatus(`⚠️ Need XNT for gas — you have ${xnt.toFixed(4)} XNT. Visit xdex.x1.xyz`);
        startingGame = false; return;
      } else if (bal < 10_000_000) {
        showToast(`⚠️ Low XNT: ${xnt.toFixed(4)} XNT — may not cover fees. Top up at xdex.x1.xyz`);
      }
    } catch {}
    ui.startBtn.disabled = true;
    let sessionOk = false;
    for (let attempt = 0; attempt < 10; attempt++) {
      showClaimingOverlay("Starting session...", attempt > 0 ? `Cooldown... retry ${attempt}/10` : "Approve in wallet");
      try {
        const ok = await startSessionOnChain();
        if (ok) { sessionOk = true; break; }
        else { hideClaimingOverlay(); showToast("Session cancelled."); ui.startBtn.disabled = false; startingGame = false; return; }
      } catch (e) {
        const msg = e.message || "";
        if (msg.includes("cooldown") || msg.includes("0x1779") || msg.includes("6009")) {
          showClaimingOverlay("Session cooldown...", `Waiting... (${(10 - attempt) * 5}s)`);
          await new Promise(r => setTimeout(r, 5000));
          continue;
        } else if (msg.includes("already in use")) {
          sessionOk = true; break;
        } else if (msg.includes("rejected")) {
          hideClaimingOverlay(); showToast("Cancelled."); ui.startBtn.disabled = false; startingGame = false; return;
        } else {
          console.error("Session error:", e);
          sessionOk = true; break;
        }
      }
    }
    hideClaimingOverlay();
    if (!sessionOk) { showToast("Could not start session. Try again."); ui.startBtn.disabled = false; startingGame = false; return; }
    game.sessionStarted = true;
  } else if (!game.sessionStarted) {
    game.sessionStarted = true;
  }
  
  startWave(); startingGame = false;
}

function dieAndReset() {
  game.phase = "dead"; sfxDeath(); game.shake = 1;
  if (navigator.vibrate) navigator.vibrate([18, 40, 18]);
  addImpact(game.player.x + PLAYER_W / 2, game.player.y + PLAYER_H);
  
  const diedOnWave = game.wave;
  ui.overlay.classList.remove("hidden"); ui.overlayTitle.textContent = "Game Over";
  ui.overlaySubtitle.textContent = `Reached Wave ${diedOnWave} · Score: ${Math.floor(game.score)}`;
  // Add continue explanation if past wave 1
  if (wallet && diedOnWave > 1) {
    const c = continueCost(diedOnWave);
    ui.overlaySubtitle.textContent += `\n🔥 Buy & burn ${c} XNT of AGI to continue from Wave ${diedOnWave}`;
  }
  ui.claimBtn.disabled = true;
  ui.startBtn.disabled = false; ui.startBtn.textContent = "Restart (Wave 1)";
  
  // Show continue option if wallet connected and died past wave 1
  const cost = continueCost(diedOnWave);
  if (wallet && diedOnWave > 1) {
    ui.continueBtn.style.display = '';
    ui.continueBtn.disabled = false;
    ui.continueBtn.textContent = `🔥 Continue Wave ${diedOnWave} (${cost} XNT)`;
    ui.continueBtn.onclick = () => doContinue(diedOnWave, cost);
  } else {
    ui.continueBtn.style.display = 'none';
  }

  // Submit score to global leaderboard
  const addr = game.walletAddress || window._walletAddress || '';
  if (game.score > 0) updateLeaderboard(Math.floor(game.score), addr);
  
  // Only reset wave if they choose restart, not here
  game._diedOnWave = diedOnWave;
  game.sessionStarted = false;
  setStatus(`Game Over on Wave ${diedOnWave}. 🔥 Continue for ${cost} XNT (buy & burn AGI) or restart free.`);
}

async function doContinue(wave, costXnt) {
  if (!wallet) { showToast("Connect wallet first"); return; }
  ui.continueBtn.disabled = true;
  ui.continueBtn.textContent = "🔥 Burning AGI...";
  
  try {
    const wk = wallet.publicKey instanceof PublicKey ? wallet.publicKey : new PublicKey(wallet.publicKey.toString());
    const lamports = Math.round(costXnt * 1e9);
    
    // XDEX swap addresses
    const XDEX_PROGRAM = new PublicKey('sEsYH97wqmfnkzHedjNcw3zyJdPvUmsa9AixhS4b4fN');
    const XDEX_POOL = new PublicKey('4sn8oCQWPikDxBkyRdd1S6bJ24oYjGF16aR7ZqCSXy4v');
    const XDEX_AMM = new PublicKey('2eFPWosizV6nSAGeSvi5tRgXLoqhjnSesra23ALA248c');
    const XDEX_XNT_VAULT = new PublicKey('FSxoLLMasBzDnqPDU7VzKXDmfp34cKJxXQsoXQEvwECf');
    const XDEX_AGI_VAULT = new PublicKey('ELG1JmpJETYxZCwFBesCrpJDukfrMmND3gKtVnsKtMgi');
    const XDEX_OBS = new PublicKey('CHobHjvibk3Tja3MfWEkVdzbJg8pDxFqh8qJ7WSUUXM4');
    const WXNT_MINT = new PublicKey('So11111111111111111111111111111111111111112');
    const AGI_MINT = new PublicKey('7SXmUpcBGSAwW5LmtzQVF9jHswZ7xzmdKqWa4nDgL3ER');
    const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
    const ASSOC_TOKEN = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
    const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
    
    function getATA(owner, mint) {
      return PublicKey.findProgramAddressSync([owner.toBuffer(), TOKEN_PROGRAM.toBuffer(), mint.toBuffer()], ASSOC_TOKEN)[0];
    }
    function getXdexAuth() {
      return PublicKey.findProgramAddressSync([new TextEncoder().encode('vault_and_lp_mint_auth_seed')], XDEX_PROGRAM)[0];
    }
    
    const wxntATA = getATA(wk, WXNT_MINT);
    const agiATA = getATA(wk, AGI_MINT);
    const authority = getXdexAuth();
    
    // Get swap quote
    const [xntBal, agiBal] = await Promise.all([
      connection.getTokenAccountBalance(XDEX_XNT_VAULT),
      connection.getTokenAccountBalance(XDEX_AGI_VAULT)
    ]);
    const reserveIn = BigInt(xntBal.value.amount);
    const reserveOut = BigInt(agiBal.value.amount);
    const amtIn = BigInt(lamports);
    const amtInFee = amtIn * 9975n / 10000n;
    const expectedAgi = Number(reserveOut * amtInFee / (reserveIn + amtInFee));
    const minOut = Math.floor(expectedAgi * 0.95);
    
    showClaimingOverlay(`Burning ${costXnt} XNT → AGI...`, "Approve in wallet");
    
    const tx = new Transaction();
    
    // Memo
    tx.add(new TransactionInstruction({
      programId: MEMO_PROGRAM,
      keys: [{ pubkey: wk, isSigner: true, isWritable: false }],
      data: new TextEncoder().encode(`MoltRunner Continue\n\nResume from Wave ${wave}\nBuy & burn ${costXnt} XNT worth of AGI\nContinue #${continueCount + 1}\n\nThis swaps ${costXnt} XNT → AGI and burns the AGI permanently.`)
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
          { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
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
          { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
        ],
        data: new Uint8Array(0),
      }));
    }
    
    // Wrap XNT
    tx.add(SystemProgram.transfer({ fromPubkey: wk, toPubkey: wxntATA, lamports }));
    tx.add(new TransactionInstruction({
      programId: TOKEN_PROGRAM,
      keys: [{ pubkey: wxntATA, isSigner: false, isWritable: true }],
      data: new Uint8Array([17]),
    }));
    
    // Swap WXNT → AGI
    const swapData = new Uint8Array(24);
    [143,190,90,218,196,30,51,222].forEach((b,i) => swapData[i] = b);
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
        { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
        { pubkey: WXNT_MINT, isSigner: false, isWritable: false },
        { pubkey: AGI_MINT, isSigner: false, isWritable: false },
        { pubkey: XDEX_OBS, isSigner: false, isWritable: true },
      ],
      data: swapData,
    }));
    
    // Burn the received AGI
    const burnData = new Uint8Array(9);
    burnData[0] = 8;
    new DataView(burnData.buffer).setBigUint64(1, BigInt(minOut), true);
    tx.add(new TransactionInstruction({
      programId: TOKEN_PROGRAM,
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
    
    const signed = await signWithWallet(tx);
    const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true, maxRetries: 3 });
    await pollTxConfirm(sig);
    
    hideClaimingOverlay();
    continueCount++;
    game.wave = wave;
    game.sessionStarted = true;
    
    showToast(`🔥 ${costXnt} XNT burned! Continuing Wave ${wave}!`);
    ui.overlay.classList.add("hidden");
    ui.continueBtn.style.display = 'none';
    
    startWave();
    
  } catch (e) {
    hideClaimingOverlay();
    const msg = e.message || '';
    if (msg.includes('rejected') || msg.includes('cancelled')) {
      showToast('Continue cancelled — no XNT burned.');
    } else {
      showToast('Continue failed: ' + msg.slice(0, 80));
    }
    ui.continueBtn.disabled = false;
    ui.continueBtn.textContent = `🔥 Continue Wave ${wave} (${costXnt} XNT)`;
  }
}

function completeWave() {
  game.phase = "waveComplete"; sfxWaveComplete();
  game.score += game.wave * 100;
  
  const agi = waveAgiBurn(game.wave);
  const x1x = waveX1xMint(game.wave);
  
  game.waveAnnounce = { text: `WAVE ${game.wave} COMPLETE!`, alpha: 1, timer: 3 };
  ui.overlay.classList.remove("hidden"); ui.overlayTitle.textContent = `Wave ${game.wave} Complete!`;
  ui.overlaySubtitle.textContent = `Burn ${agi} AGI → Mint ${x1x} X1X`;
  ui.claimBtn.disabled = false;
  ui.startBtn.textContent = "Claim & Continue"; ui.startBtn.disabled = true; // Must claim first
  setStatus(`Wave ${game.wave} complete! Claim your rewards.`); updateHUD();
}

// ═══════════════════════════════════════════════════════════════
// CLAIM
// ═══════════════════════════════════════════════════════════════

async function claimRewards() {
  if (!wallet && !TEST_MODE) { showToast("Connect wallet first."); return; }
  // claim_wave: send wave number, program calculates burn/mint
  const waveNum = game.wave;
  const x1xEst = waveX1xMint(waveNum);
  const agiEst = waveAgiBurn(waveNum);
  if (TEST_MODE || CONFIG.mode === "mock") { showToast(`Mock: Wave ${game.wave} → ${x1xEst.toFixed(1)} X1X!`); afterClaim(x1xEst); return; }
  if (!CONFIG.gameProgramId || !CONFIG.x1xMint) { showToast("Program not configured."); return; }
  ui.claimBtn.disabled = true;
  try {
    showClaimingOverlay("Claiming rewards...", "Approve in wallet");
    const wk = wallet.publicKey instanceof PublicKey ? wallet.publicKey : new PublicKey(wallet.publicKey.toString());
    if (!agiAta || !statePda || !sessionPda || !x1xAta) {
      hideClaimingOverlay(); showToast("Missing accounts — refresh and try again."); ui.claimBtn.disabled = false;
      console.error("Claim missing:", { agiAta: !!agiAta, statePda: !!statePda, sessionPda: !!sessionPda, x1xAta: !!x1xAta });
      return;
    }
    // Check XNT balance for gas fees
    try {
      const bal = await connection.getBalance(wk);
      const xnt = bal / 1e9;
      if (bal < 1_000_000) { // < 0.001 XNT — definitely can't pay fees
        hideClaimingOverlay();
        showToast(`⚠️ Not enough XNT for fees! You have ${xnt.toFixed(4)} XNT — you need at least 0.001 XNT. Get XNT at xdex.x1.xyz`);
        setStatus(`⚠️ Need XNT for gas — you have ${xnt.toFixed(4)} XNT. Visit xdex.x1.xyz`);
        ui.claimBtn.disabled = false;
        return;
      } else if (bal < 10_000_000) { // < 0.01 XNT — warn but let them try
        showToast(`⚠️ Low XNT: ${xnt.toFixed(4)} XNT — fees may fail. Top up at xdex.x1.xyz`);
      }
    } catch {}

    // Check AGI balance — need enough to burn
    try {
      const agiAccount = await getAccount(connection, agiAta, "confirmed", agiTokenProgram);
      const agiBalance = Number(agiAccount.amount) / Math.pow(10, agiDecimals);
      if (agiBalance < agiEst) {
        hideClaimingOverlay();
        showToast(`⚠️ Not enough AGI! You have ${agiBalance.toFixed(1)} but need ${agiEst} AGI to claim Wave ${waveNum}. Get AGI at xdex.x1.xyz`);
        setStatus(`⚠️ Need ${agiEst} AGI — you have ${agiBalance.toFixed(1)}. Buy AGI at xdex.x1.xyz`);
        ui.claimBtn.disabled = false;
        return;
      }
    } catch (e) {
      hideClaimingOverlay();
      showToast("⚠️ No AGI tokens in wallet! You need AGI to burn. Get AGI at xdex.x1.xyz");
      setStatus("⚠️ No AGI tokens — buy AGI at xdex.x1.xyz");
      ui.claimBtn.disabled = false;
      return;
    }

    const ixData = buildClaimWaveIxData(waveNum);
    const pid = new PublicKey(CONFIG.gameProgramId), am = new PublicKey(CONFIG.agiMint), xm = new PublicKey(CONFIG.x1xMint);

    console.log("=== CLAIM DEBUG ===");
    console.log("Wave:", waveNum, "| Burn:", agiEst, "AGI | Mint:", x1xEst, "X1X");
    console.log("Play time:", game.timer.toFixed(1), "sec");
    console.log("ixData (hex):", Array.from(ixData).map(b => b.toString(16).padStart(2, '0')).join(''));
    console.log("Accounts:", {
      state: statePda.toString(),
      session: sessionPda.toString(),
      player: wk.toString(),
      agiMint: am.toString(),
      agiAta: agiAta.toString(),
      x1xMint: xm.toString(),
      x1xAta: x1xAta.toString(),
      tokenProgram: TOKEN_PROGRAM_ID.toString(),
    });
    console.log("AGI token program (detected):", agiTokenProgram?.toString());
    console.log("X1X ATA exists:", x1xAtaExists);

    const tx = new Transaction();
    if (!x1xAtaExists) {
      console.log("Adding X1X ATA creation instruction");
      tx.add(createAssociatedTokenAccountInstruction(wk, x1xAta, wk, xm, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID));
    }
    tx.add(new TransactionInstruction({ programId: pid,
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
      data: ixData }));
    tx.feePayer = wk;
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("processed");
    tx.recentBlockhash = blockhash;

    showClaimingOverlay("Waiting for approval...", "Sign in wallet");
    const signed = await signWithWallet(tx);
    console.log("TX signed, sending...");

    showClaimingOverlay("Sending...", "Please wait...");
    const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true, maxRetries: 5 });
    console.log("TX sent:", sig);
    setStatus(`TX: ${sig.slice(0,12)}...`);

    showClaimingOverlay("Confirming...", `TX: ${sig.slice(0,8)}...`);
    await pollTxConfirm(sig);
    console.log("TX confirmed:", sig);

    hideClaimingOverlay();
    console.log("=== CLAIM SUCCESS ===");
    afterClaim(x1xEst, sig);
  } catch (e) {
    console.error("Claim error:", e);
    console.error("Error logs:", e.logs || "none");
    hideClaimingOverlay();
    const msg = e.message || "";
    const logs = (e.logs || []).join(" ");
    
    // Decode Anchor custom errors
    // Match both decimal (6008) and hex (0x1778) custom error codes
    const hexMatch = msg.match(/0x([0-9a-f]+)/i) || logs.match(/0x([0-9a-f]+)/i);
    const decMatch = msg.match(/Error Number: (\d+)/i) || logs.match(/Error Number: (\d+)/i);
    const customMatch = decMatch || hexMatch;
    const anchorErrors = {
      6000: "Invalid jumps", 6001: "Too many jumps (max 2000)",
      6002: "Math overflow", 6003: "Max X1X supply exceeded",
      6004: "Invalid curve params", 6005: "No active session — start game first",
      6006: "Session already claimed — start new game", 6007: "Invalid session",
      6008: "Play time too short for rewards", 6009: "Session cooldown — wait 30s"
    };
    
    if (msg.includes("rejected") || msg.includes("User rejected")) {
      showToast("Transaction cancelled.");
    } else if (customMatch) {
      const code = decMatch ? parseInt(decMatch[1]) : parseInt(hexMatch[1], 16);
      const desc = anchorErrors[code] || (code === 1 ? "Not enough AGI tokens to burn" : `Program error ${code}`);
      showToast(`Error: ${desc}`);
      console.error(`Anchor error ${code}: ${desc}`);
    } else if (msg.includes("0x0") || msg.includes("error: 0")) {
      showToast("Program error 0 — instruction not recognized. Program may need redeployment.");
      console.error("Raw error:", msg, "\nLogs:", logs);
    } else if (msg.includes("0x1") || msg.includes("insufficient") || msg.includes("not enough")) {
      showToast("⚠️ Not enough XNT for transaction fees! Get XNT at xdex.x1.xyz");
      setStatus("⚠️ Need more XNT for gas fees — visit xdex.x1.xyz");
    } else {
      showToast(`Claim failed: ${msg.slice(0, 100)}`);
      setStatus("Claim failed — check your wallet and try again");
      console.error("Full claim error message:", msg, "\nLogs:", logs);
    }
    ui.claimBtn.disabled = false;
  }
}

function afterClaim(amt, txSig) {
  cachedSessionCheck = null; x1xAtaExists = true;
  const agiBurned = waveAgiBurn(game.wave);
  const x1xMinted = waveX1xMint(game.wave);
  game.totalAgiBurned += agiBurned;
  game.totalX1xMinted += x1xMinted;
  showRewardNotification(amt); updateGlobalStats();
  
  // Advance to next wave
  game.wave++;
  const nextAgi = waveAgiBurn(game.wave);
  const nextX1x = waveX1xMint(game.wave);
  ui.claimBtn.disabled = true; ui.startBtn.textContent = "Next Wave →"; ui.startBtn.disabled = false;
  ui.overlayTitle.textContent = `🔥 Minted ${x1xMinted} X1X!`;
  let subText = `Burned ${agiBurned} AGI → Minted ${x1xMinted} X1X\n\nNext wave: Burn ${nextAgi} AGI → Mint ${nextX1x} X1X`;
  ui.overlaySubtitle.textContent = subText;
  // Add X1Bench link
  if (txSig) {
    const linkEl = document.createElement('a');
    linkEl.href = `https://x1bench.vercel.app/#${txSig}`;
    linkEl.target = '_blank';
    linkEl.textContent = '🔍 View Transaction on X1Bench →';
    linkEl.style.cssText = 'display:block;margin-top:8px;color:#7fff6e;font-size:10px;text-decoration:underline;cursor:pointer;font-family:monospace;';
    ui.overlaySubtitle.appendChild(document.createElement('br'));
    ui.overlaySubtitle.appendChild(linkEl);
  }
  setStatus(`Claimed! Ready for Wave ${game.wave}.`);
  updateHUD();
}

// ═══════════════════════════════════════════════════════════════
// PLAYER PHYSICS
// ═══════════════════════════════════════════════════════════════

function isOnLadder(px, py, pw, ph) {
  if (!game.level) return false;
  const cx = px + pw / 2;
  for (const L of game.level.ladders) {
    if (cx > L.x + 4 && cx < L.x + L.w - 4 && py + ph > L.y - 2 && py < L.y + L.h) return true;
  }
  return false;
}

function isOnLadderTop(px, py, pw, ph) {
  if (!game.level) return false;
  const cx = px + pw / 2;
  for (const L of game.level.ladders) {
    if (cx > L.x + 4 && cx < L.x + L.w - 4 && Math.abs(py + ph - L.y) < 8) return true;
  }
  return false;
}

function updatePlayer(dt) {
  const p = game.player;
  const lv = game.level;
  if (!lv) return;
  
  const onLadder = isOnLadder(p.x, p.y, PLAYER_W, PLAYER_H);
  
  // === LADDER MOVEMENT ===
  if (onLadder && (game.keys.up || game.keys.down)) {
    p.onLadder = true;
  }
  if (p.onLadder && !onLadder) {
    p.onLadder = false;
  }
  
  if (p.onLadder) {
    // Climbing
    p.vy = 0;
    if (game.keys.up) { p.y -= CLIMB_SPEED * dt; game.climbSoundTimer += dt; if (game.climbSoundTimer > 0.2) { sfxClimb(); game.climbSoundTimer = 0; } }
    if (game.keys.down) { p.y += CLIMB_SPEED * dt; game.climbSoundTimer += dt; if (game.climbSoundTimer > 0.2) { sfxClimb(); game.climbSoundTimer = 0; } }
    
    // Horizontal on ladder
    p.vx = 0;
    if (game.keys.left) { p.vx = -MOVE_SPEED * 0.5; p.facingRight = false; }
    if (game.keys.right) { p.vx = MOVE_SPEED * 0.5; p.facingRight = true; }
    p.x += p.vx * dt;
    
    // Jump off ladder
    if (game.keys.jumpJustPressed) {
      p.onLadder = false;
      p.vy = JUMP_VEL;
      p.grounded = false;
      game.totalJumps++;
      sfxJump();
      addDust(p.x + PLAYER_W / 2, p.y + PLAYER_H);
      game.keys.jumpJustPressed = false;
    }
    
    // Platform collision while climbing
    for (const pl of lv.platforms) {
      if (p.x + PLAYER_W > pl.x && p.x < pl.x + pl.w) {
        // Stop at top of platform (don't go through)
        if (game.keys.up && p.y + PLAYER_H <= pl.y + pl.h + 4 && p.y + PLAYER_H >= pl.y) {
          p.y = pl.y - PLAYER_H;
          p.grounded = true;
          p.onLadder = false;
        }
      }
    }
  } else {
    // === NORMAL MOVEMENT ===
    p.vx = 0;
    if (game.keys.left) { p.vx = -MOVE_SPEED; p.facingRight = false; }
    if (game.keys.right) { p.vx = MOVE_SPEED; p.facingRight = true; }
    
    // Drop through platform — press Down + Jump on a non-ground platform (check BEFORE jump)
    if (game.keys.down && game.keys.jumpJustPressed && p.grounded) {
      let onFloating = false;
      for (const pl of lv.platforms) {
        if (!pl.isGround && p.x + PLAYER_W > pl.x + 2 && p.x < pl.x + pl.w - 2 &&
            Math.abs((p.y + PLAYER_H) - pl.y) < 6) {
          onFloating = true; break;
        }
      }
      if (onFloating) {
        p.y += 8;
        p.grounded = false;
        p.vy = 50;
        game.keys.jumpJustPressed = false;
        game.dropThrough = 0.25;
      }
    }

    // Jump — only on explicit press, not held
    if (game.keys.jumpJustPressed && p.grounded) {
      p.vy = JUMP_VEL;
      p.grounded = false;
      game.totalJumps++;
      sfxJump();
      addDust(p.x + PLAYER_W / 2, p.y + PLAYER_H);
      game.keys.jumpJustPressed = false;
    }
    
    // Down to enter ladder — check below feet and at current position
    if (game.keys.down && p.grounded) {
      const below = isOnLadder(p.x, p.y + 8, PLAYER_W, PLAYER_H + 8) || isOnLadderTop(p.x, p.y, PLAYER_W, PLAYER_H);
      if (below) { p.onLadder = true; p.grounded = false; p.y += 10; }
    }
    
    // Gravity
    if (!p.grounded) {
      p.vy += GRAVITY * dt;
      if (p.vy > 800) p.vy = 800;
    }
    
    // Move X
    p.x += p.vx * dt;
    
    // Clamp to screen
    if (p.x < 0) p.x = 0;
    if (p.x + PLAYER_W > BASE_W) p.x = BASE_W - PLAYER_W;
    
    // Move Y
    const prevGrounded = p.grounded;
    p.grounded = false;
    p.y += p.vy * dt;
    
    // Drop-through timer
    if (game.dropThrough > 0) game.dropThrough -= dt;
    
    // Platform collision
    for (const pl of lv.platforms) {
      if (p.x + PLAYER_W > pl.x + 2 && p.x < pl.x + pl.w - 2) {
        // Skip floating platforms while dropping through
        if (!pl.isGround && game.dropThrough > 0) continue;
        // Landing on top
        if (p.vy >= 0 && p.y + PLAYER_H >= pl.y && p.y + PLAYER_H <= pl.y + (pl.isGround ? pl.h : 14) + p.vy * dt + 4) {
          p.y = pl.y - PLAYER_H;
          p.vy = 0;
          p.grounded = true;
        }
      }
    }
    
    // Fall off screen
    if (p.y > BASE_H + 50) { dieAndReset(); return; }
  }
  
  // Always clear jumpJustPressed at end of frame
  game.keys.jumpJustPressed = false;
  
  // === COLLECT CORES ===
  for (const core of lv.cores) {
    if (core.collected) continue;
    if (p.x + PLAYER_W > core.x - CORE_SIZE / 2 && p.x < core.x + CORE_SIZE / 2 &&
        p.y + PLAYER_H > core.y - CORE_SIZE / 2 && p.y < core.y + CORE_SIZE / 2) {
      core.collected = true;
      sfxCollect();
      addCollectBurst(core.x, core.y);
      if (lv.cores.every(c => c.collected) && !lv.exit.active) {
        lv.exit.active = true;
        sfxExitOpen();
        showToast("All cores collected! Reach the exit!");
      }
      updateHUD();
    }
  }
  
  // === CHECK EXIT ===
  if (lv.exit.active) {
    const e = lv.exit;
    if (p.x + PLAYER_W > e.x && p.x < e.x + e.w && p.y + PLAYER_H > e.y && p.y < e.y + e.h) {
      completeWave(); return;
    }
  }
  
  // === ENEMY COLLISION ===
  for (const en of lv.enemies) {
    const ex = en.x - en.w / 2, ey = en.y - en.h / 2;
    if (p.x + PLAYER_W - 3 > ex && p.x + 3 < ex + en.w && p.y + PLAYER_H - 3 > ey && p.y + 3 < ey + en.h) {
      dieAndReset(); return;
    }
  }
}

// ═══════════════════════════════════════════════════════════════
// ENEMY AI — Patrol + Chase via ladders
// ═══════════════════════════════════════════════════════════════

function updateEnemies(dt) {
  if (!game.level) return;
  const px = game.player.x + PLAYER_W / 2;
  const py = game.player.y + PLAYER_H / 2;
  const diffTier = Math.floor((game.wave - 1) / 2);
  const chaseRange = 160 + game.wave * 18; // Scales more gently
  
  for (const en of game.level.enemies) {
    const dist = Math.abs(en.x - px);
    
    if (en.onLadder && en.ladderTarget) {
      // Climbing a ladder
      const targetY = en.ladderTarget.y;
      const climbDir = targetY < en.y ? -1 : 1;
      en.y += climbDir * en.speed * 0.7 * dt;
      
      // Reached target floor?
      if (Math.abs(en.y - targetY) < 4) {
        en.y = targetY;
        en.onLadder = false;
        en.ladderTarget = null;
        // Update patrol bounds to new platform
        const newPlat = findPlatformAt(en.x, en.y + en.h / 2 + 4);
        if (newPlat) {
          en.patrolLeft = newPlat.x + 10;
          en.patrolRight = newPlat.x + newPlat.w - 10;
          en.currentPlatform = newPlat;
        }
      }
    } else {
      // Patrol
      en.x += en.speed * en.dir * dt;
      if (en.x >= en.patrolRight) { en.x = en.patrolRight; en.dir = -1; }
      if (en.x <= en.patrolLeft) { en.x = en.patrolLeft; en.dir = 1; }
      
      // Chase: if player is nearby AND on a different floor, try to use a ladder
      en.chaseTimer -= dt;
      if (en.chaseTimer <= 0 && dist < chaseRange && game.wave >= 4) {
        en.chaseTimer = 2.0 + Math.random() * 1.5; // Don't check too often
        
        const playerAbove = py < en.y - TILE;
        const playerBelow = py > en.y + TILE;
        
        if (playerAbove || playerBelow) {
          // Find nearest ladder
          const ladder = findNearestLadder(en.x, en.y, playerAbove ? "up" : "down");
          if (ladder && Math.abs(ladder.x + ladder.w / 2 - en.x) < chaseRange) {
            // Move toward ladder first, then climb
            const ladderCx = ladder.x + ladder.w / 2;
            if (Math.abs(en.x - ladderCx) < 12) {
              // At ladder, start climbing
              en.onLadder = true;
              en.x = ladderCx;
              en.ladderTarget = { y: playerAbove ? ladder.y - en.h / 2 + 4 : ladder.y + ladder.h - en.h / 2 - 4 };
            } else {
              // Move toward ladder
              en.dir = ladderCx > en.x ? 1 : -1;
            }
          }
        } else {
          // Same floor: chase horizontally
          en.dir = px > en.x ? 1 : -1;
        }
      }
      
      // Keep on current platform (snap to surface)
      if (en.currentPlatform) {
        en.y = en.currentPlatform.y - en.h / 2 - (en.currentPlatform.isGround ? 0 : 1);
      }
    }
  }
}

function findPlatformAt(x, y) {
  if (!game.level) return null;
  for (const p of game.level.platforms) {
    if (x >= p.x && x <= p.x + p.w && Math.abs(y - p.y) < TILE) return p;
  }
  return null;
}

function findNearestLadder(x, y, direction) {
  if (!game.level) return null;
  let best = null, bestDist = Infinity;
  for (const L of game.level.ladders) {
    const valid = direction === "up" ? (L.y < y) : (L.y + L.h > y);
    if (!valid) continue;
    const d = Math.abs(L.x + L.w / 2 - x);
    if (d < bestDist) { bestDist = d; best = L; }
  }
  return best;
}

// ═══════════════════════════════════════════════════════════════
// EFFECTS
// ═══════════════════════════════════════════════════════════════
function addDust(x, y) { for (let i = 0; i < 5; i++) game.effects.push({ type: "dust", x: x + (Math.random()-.5)*10, y: y + Math.random()*3, vx: (Math.random()-.5)*50, vy: -20-Math.random()*30, r: 2+Math.random()*2, life: 0.35, max: 0.35 }); }
function addImpact(x, y) { for (let i = 0; i < 8; i++) game.effects.push({ type: "impact", x: x + (Math.random()-.5)*14, y: y + Math.random()*6, vx: (Math.random()-.5)*100, vy: -40-Math.random()*60, r: 2+Math.random()*2.5, life: 0.45, max: 0.45 }); }
function addCollectBurst(x, y) { for (let i = 0; i < 10; i++) { const a = (Math.PI*2*i)/10; game.effects.push({ type: "collect", x, y, vx: Math.cos(a)*(50+Math.random()*30), vy: Math.sin(a)*(50+Math.random()*30), r: 2+Math.random()*1.5, life: 0.4, max: 0.4, hue: 45+Math.random()*25 }); } }
function updateEffects(dt) { game.effects = game.effects.map(e => ({ ...e, x: e.x+e.vx*dt, y: e.y+e.vy*dt, vy: e.vy+100*dt, life: e.life-dt })).filter(e => e.life > 0); }

// ═══════════════════════════════════════════════════════════════
// RENDERING
// ═══════════════════════════════════════════════════════════════

function draw() {
  const cW = canvas.width, cH = canvas.height;
  ctx.clearRect(0, 0, cW, cH);

  // Two scales:
  // - bgScale (cover): fills the entire canvas so background has no bars
  // - scale (contain): fits game world so nothing is cropped
  const scale   = Math.min(cW / BASE_W, cH / BASE_H); // contain — game never cropped
  const bgScale = Math.max(cW / BASE_W, cH / BASE_H); // cover   — bg fills canvas
  const offX = (cW - BASE_W * scale) / 2;
  const offY = (cH - BASE_H * scale) / 2;
  const W = BASE_W, H = BASE_H;

  const sx = game.shake > 0 ? (Math.random()-.5)*6*game.shake : 0;
  const sy = game.shake > 0 ? (Math.random()-.5)*5*game.shake : 0;
  if (game.shake > 0) game.shake *= 0.9;
  if (game.shake < 0.01) game.shake = 0;

  // ── Draw background at bgScale (cover — fills canvas edge to edge, no bars) ──
  if (window._spaceBg && window._spaceBg.complete && window._spaceBg.naturalWidth) {
    const bgW = cW / bgScale, bgH = cH / bgScale;
    const bgX = (BASE_W - bgW) / 2, bgY = (BASE_H - bgH) / 2;
    ctx.save();
    ctx.translate((cW - BASE_W * bgScale) / 2, (cH - BASE_H * bgScale) / 2);
    ctx.scale(bgScale, bgScale);
    ctx.drawImage(window._spaceBg, bgX, bgY, bgW, bgH);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(bgX, bgY, bgW, bgH);
    ctx.restore();
  } else {
    const sky = ctx.createLinearGradient(0, 0, 0, cH);
    sky.addColorStop(0, "#0d0d1a"); sky.addColorStop(0.5, "#131328"); sky.addColorStop(1, "#1a1a2e");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, cW, cH);
  }



  // ── All game elements use contain scale (nothing cropped) ──
  ctx.save();
  ctx.translate(offX + sx, offY + sy);
  ctx.scale(scale, scale);
  // Stars drawn in world space (on top of background)
  
  // Stars (on top of bg for extra sparkle)
  ctx.fillStyle = "rgba(255,255,255,0.3)";
  for (let i = 0; i < 30; i++) { ctx.beginPath(); ctx.arc((i*47+11)%W, (i*31+5)%(H*0.5), 0.6+(i%3)*0.4, 0, Math.PI*2); ctx.fill(); }
  
  if (game.level) {
    const lv = game.level;
    const t = performance.now() / 1000;
    
    // === LADDERS ===
    for (const L of lv.ladders) {
      // Side rails
      ctx.strokeStyle = "#8B6914";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(L.x + 6, L.y); ctx.lineTo(L.x + 6, L.y + L.h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(L.x + L.w - 6, L.y); ctx.lineTo(L.x + L.w - 6, L.y + L.h); ctx.stroke();
      
      // Rungs
      ctx.strokeStyle = "#A67C00";
      ctx.lineWidth = 2;
      const rungSpacing = 18;
      for (let ry = L.y + 10; ry < L.y + L.h; ry += rungSpacing) {
        ctx.beginPath(); ctx.moveTo(L.x + 6, ry); ctx.lineTo(L.x + L.w - 6, ry); ctx.stroke();
      }
    }
    
    // === PLATFORMS ===
    for (const p of lv.platforms) {
      if (p.isGround) {
        // Ground — extend fill down to BASE_H + extra so no background bleeds below
        const groundBottom = BASE_H + 200; // well past the bottom edge
        ctx.fillStyle = 'rgba(68,255,136,0.08)';
        ctx.fillRect(p.x, p.y - 4, p.w, 6);
        const grd = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
        grd.addColorStop(0, "#2d5a16");
        grd.addColorStop(0.15, "#3a7520");
        grd.addColorStop(1, "#0a2004");
        ctx.fillStyle = grd;
        ctx.fillRect(p.x, p.y, p.w, p.h);
        // Solid dark fill from bottom of tile to canvas bottom — covers any bg bleed
        ctx.fillStyle = "#0a2004";
        ctx.fillRect(p.x, p.y + p.h, p.w, groundBottom - p.y - p.h);
        ctx.fillStyle = "#55cc55"; ctx.fillRect(p.x, p.y, p.w, 3);
        ctx.fillStyle = "#77ee77"; ctx.fillRect(p.x, p.y, p.w, 1.5);
      } else {
        // Platform with color that changes each wave
        const platColors = [
          { glow:'#ffcc44', edge:'#ffcc44', edgeHi:'#ffdd88', fill0:'#4a3a20', fill1:'#2a1a0a', glowRgba:'255,220,100', borderRgba:'255,200,68' }, // gold
          { glow:'#44ffaa', edge:'#44ffaa', edgeHi:'#88ffcc', fill0:'#1a3a2a', fill1:'#0a2a1a', glowRgba:'68,255,170', borderRgba:'68,255,140' },  // green
          { glow:'#ff66aa', edge:'#ff66aa', edgeHi:'#ff99cc', fill0:'#3a1a2a', fill1:'#2a0a1a', glowRgba:'255,102,170', borderRgba:'255,80,150' }, // pink
          { glow:'#44ccff', edge:'#44ccff', edgeHi:'#88ddff', fill0:'#1a2a3a', fill1:'#0a1a2a', glowRgba:'68,200,255', borderRgba:'68,180,255' },  // cyan
          { glow:'#ffaa44', edge:'#ffaa44', edgeHi:'#ffcc88', fill0:'#3a2a10', fill1:'#2a1a08', glowRgba:'255,170,68', borderRgba:'255,150,50' },   // orange
          { glow:'#aa88ff', edge:'#aa88ff', edgeHi:'#ccaaff', fill0:'#2a1a3a', fill1:'#1a0a2a', glowRgba:'170,136,255', borderRgba:'150,120,255' }, // purple
          { glow:'#ff4444', edge:'#ff4444', edgeHi:'#ff8888', fill0:'#3a1a1a', fill1:'#2a0a0a', glowRgba:'255,68,68', borderRgba:'255,50,50' },     // red
          { glow:'#44ff44', edge:'#44ff44', edgeHi:'#88ff88', fill0:'#1a3a1a', fill1:'#0a2a0a', glowRgba:'68,255,68', borderRgba:'50,255,50' },     // lime
          { glow:'#ffff44', edge:'#ffff44', edgeHi:'#ffff88', fill0:'#3a3a10', fill1:'#2a2a08', glowRgba:'255,255,68', borderRgba:'255,255,50' },   // yellow
          { glow:'#ffffff', edge:'#ffffff', edgeHi:'#ffffff', fill0:'#2a2a2a', fill1:'#1a1a1a', glowRgba:'255,255,255', borderRgba:'220,220,220' }, // white
        ];
        const pc = platColors[(game.wave - 1) % platColors.length];
        // Outer glow — layered fills, no shadowBlur
        ctx.fillStyle = `rgba(${pc.glowRgba},0.07)`;
        ctx.beginPath(); ctx.roundRect(p.x - 6, p.y - 4, p.w + 12, p.h + 8, 8); ctx.fill();
        ctx.fillStyle = `rgba(${pc.glowRgba},0.13)`;
        ctx.beginPath(); ctx.roundRect(p.x - 3, p.y - 2, p.w + 6, p.h + 4, 6); ctx.fill();
        // Solid fill
        const pg = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
        pg.addColorStop(0, pc.fill0); pg.addColorStop(1, pc.fill1);
        ctx.fillStyle = pg;
        ctx.beginPath(); ctx.roundRect(p.x, p.y, p.w, p.h, 3); ctx.fill();
        // Top edge
        ctx.fillStyle = pc.edge; ctx.fillRect(p.x, p.y, p.w, 3);
        ctx.fillStyle = pc.edgeHi; ctx.fillRect(p.x + 1, p.y, p.w - 2, 1.5);
        // Border — no shadowBlur
        ctx.strokeStyle = `rgba(${pc.borderRgba},0.7)`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(p.x, p.y, p.w, p.h, 3); ctx.stroke();
        // Bottom edge + shadow
        ctx.fillStyle = `rgba(${pc.borderRgba},0.2)`; ctx.fillRect(p.x + 1, p.y + p.h - 1, p.w - 2, 1);
        ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(p.x + 3, p.y + p.h + 1, p.w - 6, 2);
      }
    }
    
    // === EXIT PORTAL — Quantum Black Hole ===
    const ex = lv.exit;
    const ecx = ex.x + ex.w / 2;
    const ecy = ex.y + ex.h * 0.45;
    const rx = ex.w * 1.15, ry = ex.h * 0.54;
    const pulse  = Math.sin(t * 3.5) * 0.5 + 0.5;
    const pulse2 = Math.sin(t * 7.1) * 0.5 + 0.5;   // faster secondary pulse
    const spin   = t * 1.4;
    // Neon stroke — NO shadowBlur (expensive). Simulate glow with 3 layered strokes:
    // wide soft halo → medium mid → thin bright core. Looks great, costs nothing.
    function neonStroke(drawFn, color, alpha, lw, _blur) {
      const rgb = color.replace('rgb(','').replace(')','');
      ctx.save();
      // Halo
      ctx.strokeStyle = `rgba(${rgb},${(alpha*0.18).toFixed(3)})`; ctx.lineWidth = lw*5; drawFn(); ctx.stroke();
      // Mid glow
      ctx.strokeStyle = `rgba(${rgb},${(alpha*0.45).toFixed(3)})`; ctx.lineWidth = lw*2.2; drawFn(); ctx.stroke();
      // Bright core
      ctx.strokeStyle = `rgba(${rgb},${Math.min(1,alpha).toFixed(3)})`; ctx.lineWidth = lw*0.6; drawFn(); ctx.stroke();
      ctx.restore();
    }
    ctx.save();

    if (ex.active) {
      // ── 1. Deep space bloom — volumetric light bleed ──
      for (const [r, col, a] of [
        [rx*3.5, 'rgba(80,0,200,',   0.06 + pulse*0.03],
        [rx*2.4, 'rgba(140,0,255,',  0.10 + pulse*0.04],
        [rx*1.6, 'rgba(200,60,255,', 0.16 + pulse*0.06],
        [rx*1.1, 'rgba(255,120,255,',0.22 + pulse*0.08],
      ]) {
        const bg = ctx.createRadialGradient(ecx, ecy, 0, ecx, ecy, r);
        bg.addColorStop(0,   `${col}${a})`);
        bg.addColorStop(0.55,`${col}${(a*0.4).toFixed(3)})`);
        bg.addColorStop(1,   `${col}0)`);
        ctx.fillStyle = bg;
        ctx.beginPath(); ctx.ellipse(ecx, ecy, r, r*(ry/rx), 0, 0, Math.PI*2); ctx.fill();
      }

      // ── 2. Accretion disk — neon plasma, layered strokes for glow ──
      const disk = [
        { drx:rx*1.22, dry:ry*0.20, col:'rgb(255,200,80)',  a:0.9, lw:3.5, blur:12 },
        { drx:rx*1.08, dry:ry*0.17, col:'rgb(255,100,30)',  a:0.85,lw:4.5, blur:16 },
        { drx:rx*0.94, dry:ry*0.14, col:'rgb(255,40,80)',   a:0.8, lw:3.5, blur:14 },
        { drx:rx*0.80, dry:ry*0.11, col:'rgb(220,60,255)',  a:0.85,lw:3,   blur:18 },
        { drx:rx*0.66, dry:ry*0.09, col:'rgb(140,80,255)',  a:0.9, lw:2.5, blur:14 },
        { drx:rx*0.52, dry:ry*0.07, col:'rgb(80,140,255)',  a:0.95,lw:2,   blur:12 },
      ];
      for (let d = 0; d < disk.length; d++) {
        const dr = disk[d];
        const angle = spin * (d%2===0?1:-1) * (0.3 + d*0.11);
        const flashA = dr.a + pulse2*0.08;
        neonStroke(() => {
          ctx.beginPath();
          ctx.ellipse(ecx, ecy, dr.drx, dr.dry, angle, 0, Math.PI*2);
        }, dr.col, flashA, dr.lw, dr.blur);
      }

      // ── 3. Chromatic aberration arcs — RGB split around the rim ──
      const ehR = rx * 0.54;
      for (let i = 0; i < 8; i++) {
        const baseAngle = spin*0.6 + (i/8)*Math.PI*2;
        const arcSpan   = Math.PI*(0.25 + Math.sin(t*1.7+i)*0.12);
        const r2        = ehR*(1.12 + i*0.05);
        const chromCols = ['rgb(255,50,50)','rgb(50,255,180)','rgb(80,100,255)','rgb(255,200,50)',
                           'rgb(255,50,200)','rgb(50,255,80)', 'rgb(200,80,255)','rgb(255,150,50)'];
        neonStroke(() => {
          ctx.beginPath();
          ctx.ellipse(ecx, ecy, r2, r2*(ry/rx)*0.55, baseAngle, 0, arcSpan);
        }, chromCols[i], 0.7+pulse*0.25, 1.5, 10);
      }

      // ── 4. Event horizon — black void with neon photon ring ──
      const ehG = ctx.createRadialGradient(ecx, ecy, 0, ecx, ecy, ehR*1.1);
      ehG.addColorStop(0,    'rgba(0,0,0,1)');
      ehG.addColorStop(0.68, 'rgba(4,0,12,1)');
      ehG.addColorStop(0.85, `rgba(60,0,140,${0.75+pulse*0.2})`);
      ehG.addColorStop(1,    'rgba(140,0,255,0)');
      ctx.fillStyle = ehG;
      ctx.beginPath(); ctx.ellipse(ecx, ecy, ehR*1.1, ehR*(ry/rx)*1.1, 0, 0, Math.PI*2); ctx.fill();

      // Neon photon ring — the bright edge of the black hole
      neonStroke(() => {
        ctx.beginPath(); ctx.ellipse(ecx, ecy, ehR, ehR*(ry/rx), spin*0.1, 0, Math.PI*2);
      }, 'rgb(200,80,255)', 0.9+pulse*0.1, 2.5, 22);
      neonStroke(() => {
        ctx.beginPath(); ctx.ellipse(ecx, ecy, ehR*0.88, ehR*(ry/rx)*0.88, -spin*0.15, 0, Math.PI*2);
      }, 'rgb(100,200,255)', 0.7+pulse2*0.2, 1.5, 14);

      // ── 5. Polar jets — neon lightning columns ──
      for (const dir of [-1, 1]) {
        const jx  = ecx + Math.sin(t*2.3)*2.5;
        const jy0 = ecy - ry*0.5*dir;
        const jy1 = ecy - ry*3.2*dir;
        // Core jet — wide halo + thin core, no shadowBlur
        const jg = ctx.createLinearGradient(jx, jy0, jx, jy1);
        jg.addColorStop(0, `rgba(220,100,255,${0.9+pulse*0.1})`);
        jg.addColorStop(0.35,`rgba(140,60,255,0.5)`);
        jg.addColorStop(1, 'rgba(80,0,200,0)');
        const jgSoft = ctx.createLinearGradient(jx, jy0, jx, jy1);
        jgSoft.addColorStop(0, `rgba(200,80,255,0.12)`);
        jgSoft.addColorStop(1, 'rgba(80,0,200,0)');
        ctx.save();
        ctx.strokeStyle = jgSoft; ctx.lineWidth = 18; ctx.beginPath(); ctx.moveTo(jx, jy0); ctx.lineTo(jx, jy1); ctx.stroke();
        ctx.strokeStyle = jg; ctx.lineWidth = 3+pulse*2.5;
        ctx.beginPath(); ctx.moveTo(jx, jy0); ctx.lineTo(jx, jy1); ctx.stroke();
        // Flicker sub-beams
        for (let b = 0; b < 3; b++) {
          const bx = jx + (b-1)*3.5 + Math.sin(t*5+b)*1.5;
          const bg2 = ctx.createLinearGradient(bx, jy0, bx, jy1);
          bg2.addColorStop(0, `rgba(255,160,255,${0.4+pulse2*0.3})`);
          bg2.addColorStop(1, 'rgba(120,0,255,0)');
          ctx.strokeStyle = bg2; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(bx, jy0); ctx.lineTo(bx+Math.sin(t*8+b)*4, jy1); ctx.stroke();
        }
        ctx.restore();
      }

      // ── 6. Quantum particles — bright neon sparks with trails ──
      for (let i = 0; i < 16; i++) {
        const pa    = spin*(1.6+i*0.18) + (i/16)*Math.PI*2;
        const wobble = Math.sin(t*2.2+i*0.7)*0.08;
        const orb   = 0.60 + (i%4)*0.11 + wobble;
        const px    = ecx + Math.cos(pa)*rx*orb;
        const py    = ecy + Math.sin(pa)*ry*orb*0.52;
        const sz    = 1.2 + (i%5)*0.5;
        const ca    = 0.6 + Math.sin(t*4+i)*0.35;
        const neonCols = ['rgb(255,220,80)','rgb(220,80,255)','rgb(60,220,255)','rgb(255,80,120)','rgb(80,255,180)'];
        const nc = neonCols[i%5];
        const ncA = nc.replace('rgb(','rgba(').replace(')',`,${ca})`);
        const ncSoft = nc.replace('rgb(','rgba(').replace(')',`,${ca*0.18})`);
        ctx.save();
        // Soft halo ring (no shadowBlur)
        ctx.fillStyle = ncSoft; ctx.beginPath(); ctx.arc(px, py, sz*3.5, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = ncA;
        ctx.beginPath(); ctx.arc(px, py, sz, 0, Math.PI*2); ctx.fill();
        // Tiny comet tail
        const tx = px - Math.cos(pa)*sz*3;
        const ty = py - Math.sin(pa)*sz*2;
        ctx.strokeStyle = nc.replace('rgb(','rgba(').replace(')',`,${ca*0.4})`);
        ctx.lineWidth = sz*0.7;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.restore();
      }

      // ── 7. Singularity core — blinding white-hot flare ──
      const coreFlare = 0.85 + pulse2*0.15;
      const cg = ctx.createRadialGradient(ecx, ecy, 0, ecx, ecy, ehR*0.28);
      cg.addColorStop(0,   `rgba(255,255,255,${coreFlare})`);
      cg.addColorStop(0.2, `rgba(255,180,255,0.8)`);
      cg.addColorStop(0.5, `rgba(180,60,255,0.4)`);
      cg.addColorStop(1,   'rgba(80,0,180,0)');
      ctx.save();
      // Core bloom — layered fills, no shadowBlur
      const coreBloom = ctx.createRadialGradient(ecx, ecy, 0, ecx, ecy, ehR*0.7);
      coreBloom.addColorStop(0, `rgba(255,200,255,0.12)`); coreBloom.addColorStop(1, 'rgba(180,60,255,0)');
      ctx.fillStyle = coreBloom; ctx.beginPath(); ctx.arc(ecx, ecy, ehR*0.7, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.arc(ecx, ecy, ehR*0.28, 0, Math.PI*2); ctx.fill();
      ctx.restore();

      // ── 8. Neon label with glow ──
      ctx.save();
      ctx.font = "bold 9px 'Space Grotesk',monospace";
      ctx.textAlign = "center";
      // Label glow: draw text twice — wide faint then sharp bright
      ctx.fillStyle = `rgba(180,80,255,${0.25+pulse*0.1})`;
      ctx.font = "bold 11px 'Space Grotesk',monospace";
      ctx.fillText("◈ PORTAL ◈", ecx, ex.y - 5);
      ctx.font = "bold 9px 'Space Grotesk',monospace";
      ctx.fillStyle = `rgba(240,180,255,${0.85+pulse*0.15})`;
      ctx.fillText("◈ PORTAL ◈", ecx, ex.y - 5);
      ctx.restore();

    } else {
      // ── LOCKED — cold, dormant, barely breathing ──
      const dormG = ctx.createRadialGradient(ecx, ecy, 0, ecx, ecy, rx*1.3);
      dormG.addColorStop(0,   'rgba(20,10,40,0.65)');
      dormG.addColorStop(0.6, 'rgba(10,5,25,0.35)');
      dormG.addColorStop(1,   'rgba(0,0,0,0)');
      ctx.fillStyle = dormG;
      ctx.beginPath(); ctx.ellipse(ecx, ecy, rx*1.3, ry*1.3, 0, 0, Math.PI*2); ctx.fill();

      // Dashed cold ring with faint neon
      neonStroke(() => {
        ctx.setLineDash([3,7]);
        ctx.beginPath(); ctx.ellipse(ecx, ecy, rx*0.88, ry*0.88, t*0.05, 0, Math.PI*2);
        ctx.setLineDash([]);
      }, 'rgb(80,50,130)', 0.4+pulse*0.1, 1.5, 6);

      const coldG = ctx.createRadialGradient(ecx, ecy, 0, ecx, ecy, rx*0.52);
      coldG.addColorStop(0, 'rgba(0,0,0,0.92)'); coldG.addColorStop(1, 'rgba(8,3,18,0)');
      ctx.fillStyle = coldG;
      ctx.beginPath(); ctx.ellipse(ecx, ecy, rx*0.52, ry*0.52, 0, 0, Math.PI*2); ctx.fill();

      // Faint dormant singularity flicker
      const dormCore = ctx.createRadialGradient(ecx, ecy, 0, ecx, ecy, 5);
      dormCore.addColorStop(0, `rgba(120,60,180,${0.3+pulse*0.15})`);
      dormCore.addColorStop(1, 'rgba(60,0,100,0)');
      ctx.fillStyle = dormCore;
      ctx.beginPath(); ctx.arc(ecx, ecy, 5, 0, Math.PI*2); ctx.fill();

      ctx.save();
      ctx.font = "bold 9px 'Space Grotesk',monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(110,80,160,0.55)";
      ctx.fillText("🔒 LOCKED", ecx, ex.y - 5);
      ctx.restore();
    }
    ctx.textAlign = "left";
    ctx.restore();
    
    // === CORES (3D spinning X1X coins) ===
    // Wave-tinted neon halo color — shifts each wave so coins match platform theme
    const waveNeonCols = [
      [255,220,80],  // gold
      [80,255,180],  // mint
      [255,100,180], // pink
      [80,200,255],  // cyan
      [255,160,60],  // orange
      [180,100,255], // purple
      [255,80,80],   // red
      [100,255,100], // lime
      [255,255,80],  // yellow
      [220,220,255], // white
    ];
    const wnc = waveNeonCols[(game.wave-1) % waveNeonCols.length];
    const [wnr,wng,wnb] = wnc;

    for (const core of lv.cores) {
      if (core.collected) continue;
      const bob = Math.sin(t * 2.5 + core.bobOffset) * 3;
      const cx = core.x, cy = core.y + bob;
      const pulse  = 0.8 + Math.sin(t * 3   + core.bobOffset) * 0.2;
      const pulse2 = 0.5 + Math.sin(t * 7.3 + core.bobOffset) * 0.5; // fast flicker
      const r = CORE_SIZE / 2;
      const spinPhase = t * 1.8 + core.bobOffset;
      const scaleX    = Math.cos(spinPhase);
      const absScaleX = Math.abs(scaleX);
      const isFront   = scaleX >= 0;
      const coinW     = Math.max(r * absScaleX, 3);

      ctx.save();

      // ── Layer 1: big diffuse bloom (3 rings, wave-tinted) ──
      ctx.fillStyle = `rgba(${wnr},${wng},${wnb},${(0.04*pulse).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(cx, cy, r+22, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = `rgba(${wnr},${wng},${wnb},${(0.09*pulse).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(cx, cy, r+13, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = `rgba(${wnr},${wng},${wnb},${(0.18*pulse).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(cx, cy, r+6,  0, Math.PI*2); ctx.fill();
      // Gold warm inner bloom
      ctx.fillStyle = `rgba(255,200,50,${(0.28*pulse).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(cx, cy, r+3,  0, Math.PI*2); ctx.fill();

      // ── Layer 2: 4 sparkle particles drifting around the coin ──
      for (let i = 0; i < 4; i++) {
        const sa  = t * (1.4 + i*0.3) + core.bobOffset + (i/4)*Math.PI*2;
        const sr  = r + 8 + Math.sin(t*2+i)*3;
        const spx = cx + Math.cos(sa)*sr;
        const spy = cy + Math.sin(sa)*sr*0.55;
        const spa = 0.4 + Math.sin(t*5+i)*0.35;
        // Halo
        ctx.fillStyle = `rgba(${wnr},${wng},${wnb},${(spa*0.2).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(spx, spy, 3.5, 0, Math.PI*2); ctx.fill();
        // Core
        ctx.fillStyle = `rgba(255,240,140,${spa.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(spx, spy, 1.4, 0, Math.PI*2); ctx.fill();
      }

      // ── Layer 3: coin body ──
      if (!isFront) {
        const edgeGrd = ctx.createLinearGradient(cx-coinW, cy-r, cx+coinW, cy+r);
        edgeGrd.addColorStop(0, "#8B6914"); edgeGrd.addColorStop(0.5, "#A67C00"); edgeGrd.addColorStop(1, "#6B4F00");
        ctx.fillStyle = edgeGrd;
        ctx.beginPath(); ctx.ellipse(cx, cy, coinW+2, r, 0, 0, Math.PI*2); ctx.fill();
      }
      // Face — radial gradient for lit feel
      const faceGrd = ctx.createRadialGradient(cx-coinW*0.2, cy-r*0.25, 1, cx, cy, coinW);
      faceGrd.addColorStop(0,   isFront ? '#FFF176' : '#D4A017');
      faceGrd.addColorStop(0.5, isFront ? '#FFD700' : '#B8860B');
      faceGrd.addColorStop(1,   isFront ? '#C8960C' : '#8B6914');
      ctx.fillStyle = faceGrd;
      ctx.beginPath(); ctx.ellipse(cx, cy, coinW, r, 0, 0, Math.PI*2); ctx.fill();

      // Neon rim — 2 layered strokes (wide soft + thin bright)
      ctx.strokeStyle = `rgba(${wnr},${wng},${wnb},${(0.22*pulse).toFixed(3)})`;
      ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(cx, cy, coinW, r, 0, 0, Math.PI*2); ctx.stroke();
      ctx.strokeStyle = `rgba(255,220,60,${(0.75*pulse).toFixed(3)})`;
      ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(cx, cy, coinW, r, 0, 0, Math.PI*2); ctx.stroke();

      // ── Layer 4: quantum orbital rings + X1X label ──
      if (absScaleX > 0.3) {
        ctx.save();
        ctx.translate(cx, cy); ctx.scale(scaleX, 1);
        // Orbital rings — neon tinted
        const ringA = (0.35 * absScaleX * pulse).toFixed(3);
        ctx.strokeStyle = `rgba(${wnr},${wng},${wnb},${ringA})`; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(0, 0, r*0.72, r*0.36, Math.PI*0.15, 0, Math.PI*2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, 0, r*0.72, r*0.36, -Math.PI*0.15, 0, Math.PI*2); ctx.stroke();
        ctx.strokeStyle = `rgba(255,220,80,${(0.25*absScaleX).toFixed(3)})`; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(0, 0, r*0.65, r*0.2, 0, 0, Math.PI*2); ctx.stroke();
        // Electron dots — neon tinted
        for (let i = 0; i < 3; i++) {
          const oa = t*3.2 + (i/3)*Math.PI*2;
          const ox = Math.cos(oa)*r*0.62, oy = Math.sin(oa)*r*0.29;
          // halo
          ctx.fillStyle = `rgba(${wnr},${wng},${wnb},${(0.3*absScaleX).toFixed(3)})`;
          ctx.beginPath(); ctx.arc(ox, oy, 3.2, 0, Math.PI*2); ctx.fill();
          // bright core
          ctx.fillStyle = `rgba(255,240,140,${(0.9*absScaleX).toFixed(3)})`;
          ctx.beginPath(); ctx.arc(ox, oy, 1.6, 0, Math.PI*2); ctx.fill();
        }
        // X1X label — dark with bright fill
        ctx.fillStyle = `rgba(20,10,0,${(0.9*absScaleX).toFixed(3)})`;
        ctx.font = `bold ${Math.floor(r*0.66)}px 'Space Grotesk',sans-serif`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("X1X", 0.5, 1.5);
        ctx.fillStyle = `rgba(255,240,160,${(0.55*absScaleX).toFixed(3)})`;
        ctx.fillText("X1X", 0, 1);
        ctx.restore();
      }

      // ── Layer 5: top shine + fast flicker sparkle ──
      ctx.fillStyle = `rgba(255,255,255,${(0.4*absScaleX*pulse).toFixed(3)})`;
      ctx.beginPath(); ctx.ellipse(cx - coinW*0.15, cy - r*0.35, coinW*0.3, r*0.2, -0.2, 0, Math.PI*2); ctx.fill();
      // Fast flicker highlight dot
      if (pulse2 > 0.7) {
        ctx.fillStyle = `rgba(255,255,255,${((pulse2-0.7)*1.8*absScaleX).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(cx - coinW*0.1, cy - r*0.28, 1.5, 0, Math.PI*2); ctx.fill();
      }

      ctx.restore();
    }
    
    // === ENEMIES ===
    for (const en of lv.enemies) {
      const bobble = en.onLadder ? 0 : Math.sin(t * 6 + en.bobOffset) * 1.5;
      if (en.kind === "orb") drawDroneEnemy(en.x, en.y + bobble, en.w, en.h, t);
      else drawBoxEnemy(en.x, en.y + bobble, en.w, en.h, t, en.dir);
    }
    
    // === PLAYER GLOW TRAIL ===
    if (!game.playerTrail) game.playerTrail = [];
    const pCX = game.player.x + PLAYER_W/2, pCY = game.player.y + PLAYER_H/2;
    // Add multiple trail points per frame for density
    game.playerTrail.push({x: pCX, y: pCY, life: 1.0, hue: 0});
    game.playerTrail.push({x: pCX + (Math.random()-0.5)*4, y: pCY + (Math.random()-0.5)*4, life: 0.8, hue: 1});
    // Update and draw trail
    for (let i = game.playerTrail.length - 1; i >= 0; i--) {
      const tr = game.playerTrail[i];
      tr.life -= 0.02; // slower fade = longer trail
      if (tr.life <= 0) { game.playerTrail.splice(i, 1); continue; }
      const alpha = tr.life * 0.3;
      const size = 6 + (1 - tr.life) * 14; // grows bigger as it fades
      ctx.save();
      ctx.globalAlpha = alpha;
      // Color shifts from pink → purple → blue as it fades
      const r = Math.floor(239 * tr.life + 100 * (1-tr.life));
      const g = Math.floor(35 * tr.life + 50 * (1-tr.life));
      const b = Math.floor(60 * tr.life + 200 * (1-tr.life));
      // Layered glow, no shadowBlur
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha*0.15})`;
      ctx.beginPath(); ctx.arc(tr.x, tr.y, size*1.8, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
      ctx.beginPath(); ctx.arc(tr.x, tr.y, size, 0, Math.PI*2); ctx.fill();
      // Inner bright core
      ctx.globalAlpha = alpha * 1.5;
      ctx.fillStyle = `rgba(255,200,220,${alpha*0.6})`;
      ctx.beginPath(); ctx.arc(tr.x, tr.y, size*0.3, 0, Math.PI*2); ctx.fill();
      ctx.restore();
    }
    // Longer trail
    if (game.playerTrail.length > 50) game.playerTrail.splice(0, game.playerTrail.length - 50);
    
    // === PLAYER ===
    const p = game.player;
    const legAnim = (p.grounded || p.onLadder) && (Math.abs(game.keys.left ? -1 : game.keys.right ? 1 : 0) > 0) ? Math.sin(t * 10) * 5 : 0;
    drawPixelClaw(ctx, p.x, p.y, legAnim, p.facingRight);
    
    // === EFFECTS ===
    for (const e of game.effects) {
      const alpha = e.life / e.max;
      if (e.type === "collect") ctx.fillStyle = `hsla(${e.hue||45},100%,60%,${alpha})`;
      else if (e.type === "impact") ctx.fillStyle = `rgba(255,70,70,${alpha*0.7})`;
      else ctx.fillStyle = `rgba(160,140,100,${alpha*0.5})`;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r * alpha, 0, Math.PI * 2); ctx.fill();
    }
  }
  
  // === CANVAS HUD ===
  if (game.phase === "playing" && game.level) {
    // Show wave reward top-right
    ctx.font = "600 12px 'JetBrains Mono',monospace";
    ctx.textAlign = "right"; ctx.fillStyle = "rgba(255,215,0,0.7)";
    ctx.fillText(`🔥${waveAgiBurn(game.wave)} AGI → ${waveX1xMint(game.wave)} X1X`, W - 12, 20);
    
    const collected = game.level.cores.filter(c => c.collected).length, total = game.level.cores.length;
    ctx.textAlign = "center"; ctx.font = "600 14px 'Space Grotesk',sans-serif";
    ctx.fillStyle = collected === total ? "rgba(127,255,110,0.9)" : "rgba(255,215,0,0.85)";
    ctx.fillText(`✦ ${collected}/${total}`, W / 2, 20);
    
    ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,255,255,0.65)"; ctx.font = "600 14px 'Space Grotesk',sans-serif";
    ctx.fillText(`Wave ${game.wave}`, 12, 20);
    
    // Timer countdown
    const waveTime = getWaveTime(game.wave);
    const rem = Math.max(0, waveTime - game.timer);
    const mins = Math.floor(rem / 60);
    const secs = Math.floor(rem % 60);
    const timerStr = `${mins}:${secs.toString().padStart(2,'0')}`;
    const urgent = rem < 10;
    const critical = rem < 5;
    ctx.textAlign = "left";
    ctx.font = `700 ${urgent ? '16' : '13'}px 'JetBrains Mono',monospace`;
    ctx.fillStyle = critical ? 'rgba(255,60,60,0.95)' : urgent ? 'rgba(255,180,0,0.9)' : 'rgba(255,255,255,0.5)';
    ctx.fillText(`⏱ ${timerStr}`, 12, 38);
    // Flash effect when critical
    if (critical && Math.floor(rem * 3) % 2 === 0) {
      ctx.fillStyle = 'rgba(255,0,0,0.12)';
      ctx.fillRect(0, 0, W, 4);
    }
  }
  
  // Wave announcement
  if (game.waveAnnounce.alpha > 0) {
    ctx.save(); ctx.globalAlpha = game.waveAnnounce.alpha;
    ctx.font = "bold 42px 'Space Grotesk',sans-serif"; ctx.textAlign = "center";
    ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillText(game.waveAnnounce.text, W/2+2, H/2+2);
    ctx.fillStyle = "#7fff6e"; ctx.fillText(game.waveAnnounce.text, W/2, H/2);
    ctx.textAlign = "left"; ctx.restore();
  }
  
  // Menu idle
  if (!game.level) {
    ctx.font = "bold 22px 'Space Grotesk',sans-serif"; ctx.textAlign = "center";
    ctx.fillStyle = "rgba(127,255,110,0.5)"; ctx.fillText("MoltRunner Reloaded", W/2, H/2-16);
    ctx.font = "13px 'Space Grotesk',sans-serif"; ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fillText("Connect wallet & press Start", W/2, H/2+8); ctx.textAlign = "left";
  }
  
  ctx.restore();
}

function drawDroneEnemy(x, y, w, h, t) {
  const cx = x, cy = y;
  ctx.fillStyle = "rgba(147,51,234,0.2)"; ctx.beginPath(); ctx.ellipse(cx, cy, w/2+3, h/2+3, 0, 0, Math.PI*2); ctx.fill();
  const g = ctx.createRadialGradient(cx, cy-2, 0, cx, cy, w/2); g.addColorStop(0, "#a855f7"); g.addColorStop(1, "#6b21a8");
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, w/2, h/2, 0, 0, Math.PI*2); ctx.fill();
  // Glow fill instead of shadowBlur
  ctx.fillStyle = "rgba(255,0,0,0.15)";
  ctx.beginPath(); ctx.ellipse(cx-4, cy-1, 4.5, 5.5, 0, 0, Math.PI*2); ctx.ellipse(cx+4, cy-1, 4.5, 5.5, 0, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = "#ff0000";
  ctx.beginPath(); ctx.ellipse(cx-4, cy-1, 2.5, 3.5, 0, 0, Math.PI*2); ctx.ellipse(cx+4, cy-1, 2.5, 3.5, 0, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(cx-5, cy-3, 1, 0, Math.PI*2); ctx.arc(cx+3, cy-3, 1, 0, Math.PI*2); ctx.fill();
  ctx.strokeStyle = "#a855f7"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, cy-h/2); ctx.lineTo(cx, cy-h/2-4); ctx.stroke();
  ctx.fillStyle = "#ff0000"; ctx.beginPath(); ctx.arc(cx, cy-h/2-5, 2, 0, Math.PI*2); ctx.fill();
}

function drawBoxEnemy(x, y, w, h, t, dir) {
  const rx = x - w / 2, ry = y - h / 2;
  ctx.fillStyle = "rgba(0,0,0,0.12)"; ctx.beginPath(); ctx.ellipse(x, y + h / 2 + 3, w / 2 + 1, 2.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#374151"; ctx.fillRect(rx + w * 0.2, ry + h - 1, 4, 5); ctx.fillRect(rx + w * 0.6, ry + h - 1, 4, 5);
  const bg = ctx.createLinearGradient(rx, ry, rx, ry + h); bg.addColorStop(0, "#6b7280"); bg.addColorStop(1, "#374151");
  ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(rx, ry, w, h, 4); ctx.fill();
  ctx.fillStyle = "#1f2937"; ctx.beginPath(); ctx.roundRect(rx + 3, ry + 3, w - 6, h * 0.5, 2); ctx.fill();
  // Glow fill instead of shadowBlur
  ctx.fillStyle = "rgba(251,191,36,0.15)";
  ctx.beginPath(); ctx.arc(rx + w * 0.3, ry + h * 0.28, 4.5, 0, Math.PI * 2); ctx.arc(rx + w * 0.7, ry + h * 0.28, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fbbf24";
  ctx.beginPath(); ctx.arc(rx + w * 0.3, ry + h * 0.28, 2.5, 0, Math.PI * 2); ctx.arc(rx + w * 0.7, ry + h * 0.28, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#ef4444"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(rx + w * 0.3, ry + h * 0.48); ctx.lineTo(rx + w * 0.5, ry + h * 0.43); ctx.lineTo(rx + w * 0.7, ry + h * 0.48); ctx.stroke();
  ctx.fillStyle = "#ef4444"; ctx.beginPath(); ctx.arc(x, ry - 4, 2.5, 0, Math.PI * 2); ctx.fill();
}

// ── Moltling color palette (set by MoltLab bridge, fallback to default red) ──
let _clawPalette = null;
function _buildClawPalette(hex) {
  const rr = (hex >> 16) & 255, gg = (hex >> 8) & 255, bb = hex & 255;
  const cl = v => Math.max(0, Math.min(255, v | 0));
  return {
    hi:  `rgb(${cl(rr+50)},${cl(gg+50)},${cl(bb+50)})`,  // highlight (top rows)
    mid: `rgb(${rr},${gg},${bb})`,                         // body mid
    shd: `rgb(${cl(rr-45)},${cl(gg-45)},${cl(bb-45)})`,   // shadow (bottom rows)
    arm: `rgb(${rr},${gg},${bb})`,                         // arms + antennae
    leg: `rgb(${cl(rr-45)},${cl(gg-45)},${cl(bb-45)})`,   // legs
    blush: `rgba(${cl(rr+40)},${cl(gg+40)},${cl(bb+40)},0.35)`, // cheek blush
  };
}
// Read color directly from parent MoltLab state (same-origin, no injection needed)
function _readParentMoltlingColor() {
  try {
    var p = window.parent;
    if (!p || p === window) return null;
    // Use MoltLab's exposed accessor
    if (typeof p._selectedPetHex === 'function') return p._selectedPetHex();
  } catch(e) {}
  return null;
}

var _clawPaletteHex = null; // track which hex we built from
var _clawCheckCounter = 0;
function _getClawPalette() {
  // Re-check parent every ~60 frames (~1 sec) so pet switches propagate
  _clawCheckCounter++;
  if (_clawCheckCounter > 60 || !_clawPalette) {
    _clawCheckCounter = 0;
    // Check injected property first
    var hex = window._moltlingColor;
    // Then try reading from parent
    if (hex == null) hex = _readParentMoltlingColor();
    if (hex != null && hex !== _clawPaletteHex) {
      _clawPaletteHex = hex;
      _clawPalette = _buildClawPalette(hex);
    }
  }
  if (_clawPalette) return _clawPalette;
  // Default: classic red
  return { hi: "#ff5c7a", mid: "#ef233c", shd: "#c1121f", arm: "#ef233c", leg: "#c1121f", blush: "rgba(255,180,193,0.45)" };
}
// Allow MoltLab to update color at any time (e.g. pet switch)
window._setMoltlingColor = function(hex) { _clawPalette = _buildClawPalette(hex); };
// Also listen for postMessage from parent (backup)
window.addEventListener('message', function(e) {
  if (e.data && e.data.type === 'moltlingColor' && e.data.hex != null) {
    window._moltlingColor = e.data.hex;
    _clawPalette = _buildClawPalette(e.data.hex);
  }
});

function drawPixelClaw(ctx, x, y, leg = 0, right = true) {
  const s = 2.8;
  const pal = _getClawPalette();
  ctx.save();
  if (!right) { ctx.translate(x + PLAYER_W, 0); ctx.scale(-1, 1); x = 0; }
  const shape = ["0011111100","0111111110","1111111111","1111111111","1111111111","1111111111","0111111110","0011111100"];
  shape.forEach((row, ry) => { for (let rx = 0; rx < row.length; rx++) { if (row[rx] === "1") { ctx.fillStyle = ry <= 2 ? pal.hi : ry >= 6 ? pal.shd : pal.mid; ctx.fillRect(x + rx * s, y + ry * s, s + 0.5, s + 0.5); } } });
  ctx.fillStyle = pal.arm;
  ctx.fillRect(x - s, y + s * 3, s * 1.8, s * 1.8); ctx.fillRect(x + s * 9, y + s * 3, s * 1.8, s * 1.8);
  ctx.fillRect(x + s * 3, y - s * 1.3, s, s * 1.3); ctx.fillRect(x + s * 6, y - s * 1.3, s, s * 1.3);
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(x + s * 3, y + s * 3, s * 2, s * 2); ctx.fillRect(x + s * 6, y + s * 3, s * 2, s * 2);
  ctx.fillStyle = "#fff";
  ctx.fillRect(x + s * 3.8, y + s * 3, s * 0.7, s * 0.7); ctx.fillRect(x + s * 6.8, y + s * 3, s * 0.7, s * 0.7);
  ctx.fillStyle = pal.blush;
  ctx.fillRect(x + s * 2, y + s * 5, s * 1, s * 0.6); ctx.fillRect(x + s * 6.5, y + s * 5, s * 1, s * 0.6);
  ctx.fillStyle = pal.leg;
  ctx.fillRect(x + s * 3, y + s * 8, s * 1.8, s * 1.2); ctx.fillRect(x + s * (6 + leg / 7), y + s * 8, s * 1.8, s * 1.2);
  ctx.restore();
}

// ═══════════════════════════════════════════════════════════════
// HUD
// ═══════════════════════════════════════════════════════════════
function updateHUD() {
  if (ui.score) ui.score.textContent = Math.floor(game.score).toString();
  if (ui.agiBurned) ui.agiBurned.textContent = game.totalAgiBurned.toFixed(2);
  if (ui.x1xMinted) ui.x1xMinted.textContent = game.totalX1xMinted.toFixed(1);
  if (ui.waveDisplay) ui.waveDisplay.textContent = game.wave.toString();
  if (ui.timerDisplay) { const rem = Math.max(0, getWaveTime(game.wave)-game.timer); const m = Math.floor(rem/60), s = Math.floor(rem%60); ui.timerDisplay.textContent = `${m}:${s.toString().padStart(2,"0")}`; }
  if (ui.coreCount && game.level) { const c = game.level.cores.filter(c => c.collected).length, t = game.level.cores.length; ui.coreCount.textContent = `${c}/${t}`; }
}

function updateLeaderboard(score, addr) {
  if (!score) return;
  if (!addr) addr = 'anonymous';
  // Submit to global leaderboard API
  fetch('/api/runner-scores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ wallet: addr, score: Math.floor(score), wave: game.wave, agiBurned: game.totalAgiBurned, x1xMinted: game.totalX1xMinted })
  }).then(r => r.json()).then(d => {
    if (d.stats) {
      const s = d.stats;
      setStatus(`Rank #${d.rank} · Best Wave: ${s.bestWave} · Games: ${s.totalGames}`);
      // Show in player stats card
      const card = document.getElementById('player-stats-card');
      const el = document.getElementById('player-stats');
      if (card && el) {
        card.style.display = 'block';
        el.innerHTML = `
          <div>🏅 Rank <strong style="color:#a47dff">#${d.rank}</strong></div>
          <div>🌊 Best Wave <strong style="color:#00d4ff">${s.bestWave}</strong></div>
          <div>🎮 Games <strong style="color:#fff">${s.totalGames}</strong></div>
          <div>🔥 AGI Burned <strong style="color:#ff8c42">${(s.totalAgiBurned||0).toLocaleString()}</strong></div>
          <div>💰 X1X Earned <strong style="color:#a47dff">${(s.totalX1xMinted||0).toLocaleString()}</strong></div>
          <div>⭐ Best Score <strong style="color:#ffd700">${(s.bestScore||0).toLocaleString()}</strong></div>
        `;
      }
    }
    if (d.newHighScore) showToast('🏆 New personal best!');
    loadGlobalLeaderboard();
  }).catch(() => {});
  // Also save locally as fallback
  const k = "moltrunner_lb"; const l = JSON.parse(localStorage.getItem(k)||"[]");
  l.push({ score, address: addr, wave: game.wave }); l.sort((a,b) => b.score-a.score);
  localStorage.setItem(k, JSON.stringify(l.slice(0,5)));
}
function loadGlobalLeaderboard() {
  fetch('/api/runner-scores').then(r => r.json()).then(d => {
    if (d.scores && ui.leaderboard) {
      if (d.scores.length === 0) {
        ui.leaderboard.innerHTML = '<div style="opacity:0.5;font-size:12px;">No scores yet — be the first!</div>';
        return;
      }
      ui.leaderboard.innerHTML = d.scores.slice(0, 10).map((t, i) => {
        const addr = t.wallet ? t.wallet.slice(0,4) + '...' + t.wallet.slice(-4) : '???';
        const medal = i===0?'🥇':i===1?'🥈':i===2?'🥉':'';
        const agi = t.totalAgiBurned || 0;
        const x1x = t.totalX1xMinted || 0;
        const fmtNum = (n) => n >= 1000 ? (n/1000).toFixed(1).replace(/\.0$/,'') + 'k' : Math.floor(n).toString();
        return `<div class="lb-pill" style="padding:8px 10px;margin-bottom:6px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);border-radius:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <span style="font-weight:700;font-size:13px;">${medal} #${i+1} ${addr}</span>
            <span style="font-size:12px;color:#30e8a0;font-weight:700;">${(t.totalScore||t.score||0).toLocaleString()} pts</span>
          </div>
          <div style="display:flex;gap:8px;font-size:11px;color:rgba(255,255,255,0.5);flex-wrap:wrap;">
            <span style="color:#ff8844;">🔥 ${fmtNum(agi)} AGI</span>
            <span style="color:#a47dff;">💰 ${fmtNum(x1x)} X1X</span>
            <span>🌊 W${t.bestWave||t.wave||1}</span>
            <span>🎮 ${t.totalGames||1}</span>
          </div>
        </div>`;
      }).join('');
    }
  }).catch(() => initLeaderboardLocal());
}
function initLeaderboardLocal() {
  const l = JSON.parse(localStorage.getItem("moltrunner_lb")||"[]");
  if (ui.leaderboard) ui.leaderboard.innerHTML = l.map((t,i) => `<div class="lb-pill">#${i+1} ${formatAddress(t.address)} · ${t.score} (W${t.wave||1})</div>`).join("");
}
function initLeaderboard() {
  loadGlobalLeaderboard();
  setInterval(loadGlobalLeaderboard, 30000);
}

// ═══════════════════════════════════════════════════════════════
// RESIZE
// ═══════════════════════════════════════════════════════════════
let lastSize = { w: 0, h: 0 };
// Fullscreen toggle
// CSS fake fullscreen — covers viewport with position:fixed, never calls requestFullscreen.
// Result: wallet popups work on ALL platforms (Windows/Mac/Linux) — no Fullscreen API restriction.
let _fakeFSActive = false;

function toggleFullscreen() {
  _fakeFSActive = !_fakeFSActive;
  resizeGame();
}

// No fullscreen juggling needed — just sign directly
async function signWithWallet(tx) {
  return await wallet.signTransaction(tx);
}
// Fullscreen is fixed on load — no keyboard toggle

// Music mute exposed to parent MoltLab page
window._runnerToggleMusic = function() { return toggleMusic(); };
window._runnerMusicOn = function() { return _musicOn && !_musicMuted; };

function resizeGame() {
  if (window._resizeBlocked) return;
  const isPortrait = window.innerHeight > window.innerWidth;
  document.body.classList.toggle("portrait", isPortrait);
  let w, h;
  if (_fakeFSActive) {
    // Iframe is now aspect-ratio:1280/560 — just fill it 100%
    w = window.innerWidth;
    h = window.innerHeight;
    canvasWrap.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border-radius:0;border:none;z-index:999;background:#000;';
    canvas.style.cssText = `display:block;width:${w}px;height:${h}px;touch-action:none;`;
  } else {
    canvasWrap.style.cssText = '';
    const rect = canvasWrap.getBoundingClientRect();
    w = rect.width;
    h = Math.round(w * BASE_H / BASE_W);
    canvas.style.cssText = `display:block;width:${w}px;height:${h}px;touch-action:none;`;
    canvasWrap.style.height = h + 'px';
  }
  w = Math.max(320, Math.floor(w)); h = Math.max(200, Math.floor(h));
  if (w === lastSize.w && h === lastSize.h) return;
  lastSize = { w, h }; canvas.width = w; canvas.height = h;
}

// No fullscreenchange listeners needed — we use CSS fake fullscreen

// ═══════════════════════════════════════════════════════════════
// INPUT
// ═══════════════════════════════════════════════════════════════
window.addEventListener("keydown", (e) => {
  if (e.code === "ArrowLeft" || e.key === "a") game.keys.left = true;
  if (e.code === "ArrowRight" || e.key === "d") game.keys.right = true;
  if (e.code === "ArrowUp" || e.key === "w") { e.preventDefault(); game.keys.up = true; }
  if (e.code === "ArrowDown" || e.key === "s") { e.preventDefault(); game.keys.down = true; }
  if (e.code === "ArrowLeft" || e.key === "a") { e.preventDefault(); }
  if (e.code === "ArrowRight" || e.key === "d") { e.preventDefault(); }
  if (e.code === "Space") { e.preventDefault(); game.keys.jumpJustPressed = true; }

});
window.addEventListener("keyup", (e) => {
  if (e.code === "ArrowLeft" || e.key === "a") game.keys.left = false;
  if (e.code === "ArrowRight" || e.key === "d") game.keys.right = false;
  if (e.code === "ArrowUp" || e.key === "w") game.keys.up = false;
  if (e.code === "ArrowDown" || e.key === "s") game.keys.down = false;
});

// Touch controls
["touchLeft","touchRight","touchJump","touchUp","touchDown"].forEach(id => {
  const el = ui[id]; if (!el) return;
  const key = id === "touchLeft" ? "left" : id === "touchRight" ? "right" : id === "touchUp" ? "up" : id === "touchDown" ? "down" : null;
  if (key) {
    el.addEventListener("pointerdown", (e) => { e.preventDefault(); game.keys[key] = true; });
    el.addEventListener("pointerup", () => game.keys[key] = false);
    el.addEventListener("pointerleave", () => game.keys[key] = false);
  }
  if (id === "touchJump") {
    el.addEventListener("pointerdown", (e) => { e.preventDefault(); game.keys.jumpJustPressed = true; unlockAudio(); });
  }
});

canvas.addEventListener("pointerdown", () => { if (!audioUnlocked) unlockAudio(); });

// ── Mobile touch controls (direct game.keys manipulation — no keyboard events needed) ──
if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
  let touchId = null, touchStartX = 0, touchStartY = 0, touchStartTime = 0;

  canvas.addEventListener('touchstart', function(e) {
    e.preventDefault();
    unlockAudio();
    const t = e.changedTouches[0];
    touchId = t.identifier;
    touchStartX = t.clientX;
    touchStartY = t.clientY;
    touchStartTime = Date.now();
    // Left half = left, right half = right
    game.keys.left = false;
    game.keys.right = false;
    if (t.clientX < canvas.getBoundingClientRect().left + canvas.getBoundingClientRect().width / 2) {
      game.keys.left = true;
    } else {
      game.keys.right = true;
    }
  }, { passive: false });

  canvas.addEventListener('touchmove', function(e) {
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier !== touchId) continue;
      const mid = canvas.getBoundingClientRect().left + canvas.getBoundingClientRect().width / 2;
      game.keys.left = t.clientX < mid;
      game.keys.right = t.clientX >= mid;
    }
  }, { passive: false });

  canvas.addEventListener('touchend', function(e) {
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier !== touchId) continue;
      game.keys.left = false;
      game.keys.right = false;
      const elapsed = Date.now() - touchStartTime;
      const dx = Math.abs(e.changedTouches[i].clientX - touchStartX);
      const dy = e.changedTouches[i].clientY - touchStartY;
      // Quick tap (< 200ms, little movement) = jump
      if (elapsed < 200 && dx < 30 && Math.abs(dy) < 30) {
        game.keys.jumpJustPressed = true;
      }
      // Swipe up = jump
      if (dy < -40 && Math.abs(dx) < 60) {
        game.keys.jumpJustPressed = true;
      }
      touchId = null;
    }
  }, { passive: false });

  canvas.addEventListener('touchcancel', function(e) {
    e.preventDefault();
    game.keys.left = false;
    game.keys.right = false;
    touchId = null;
  }, { passive: false });

  // No overlay buttons — fullscreen handled by MoltLab parent
}

ui.connectBtn.addEventListener("click", connectWallet);
ui.startBtn.addEventListener("click", (e) => {
  e.stopPropagation(); unlockAudio();
  if (game.phase === "menu") { game.wave = 1; beginGame(); }
  else if (game.phase === "dead") { game.wave = 1; continueCount = 0; game.sessionStarted = false; ui.continueBtn.style.display = 'none'; beginGame(); }
  else if (game.phase === "waveComplete") { beginGame(); } // Next wave (after claim)
});
ui.claimBtn.addEventListener("click", () => claimRewards());

window.addEventListener("beforeunload", (e) => { if (game.phase === "playing" || game.phase === "waveComplete") { e.preventDefault(); e.returnValue = ""; } });

// ═══════════════════════════════════════════════════════════════
// GAME LOOP
// ═══════════════════════════════════════════════════════════════
let lastFrame = performance.now();
function loop(now) {
  const dt = Math.min(0.033, (now - lastFrame) / 1000);
  lastFrame = now;
  if (game.phase === "playing") {
    game.timer += dt; game.totalTime += dt; game.score += dt * 8;
    // Wave timer — scales per wave
    if (game.timer >= getWaveTime(game.wave)) { showToast("⏱ Time's up!"); dieAndReset(); }
    updatePlayer(dt); updateEnemies(dt); updateEffects(dt);
    if (game.waveAnnounce.timer > 0) { game.waveAnnounce.timer -= dt; if (game.waveAnnounce.timer < 0.5) game.waveAnnounce.alpha = game.waveAnnounce.timer / 0.5; if (game.waveAnnounce.timer <= 0) game.waveAnnounce.alpha = 0; }
    updateHUD();
  } else if (game.phase === "waveComplete") {
    updateEffects(dt);
    if (game.waveAnnounce.timer > 0) { game.waveAnnounce.timer -= dt; if (game.waveAnnounce.timer < 0.5) game.waveAnnounce.alpha = game.waveAnnounce.timer / 0.5; if (game.waveAnnounce.timer <= 0) game.waveAnnounce.alpha = 0; }
  }
  draw();
  requestAnimationFrame(loop);
}

// ═══════════════════════════════════════════════════════════════
// MOBILE
// ═══════════════════════════════════════════════════════════════
function setupBackpack() {
  if (!ui.backpackBtn) return;
  if (!/iphone|ipad|ipod|android/i.test(navigator.userAgent)) return;
  ui.backpackBtn.classList.remove("hidden"); ui.backpackHint?.classList.remove("hidden");
  ui.backpackBtn.addEventListener("click", () => { const u = encodeURIComponent(location.href); location.href = `backpack://browse?url=${u}`; setTimeout(() => { location.href = `https://backpack.app/ul/v1/browse/${u}`; }, 800); });
}
function setupTouch() {
  if (/iphone|ipad|ipod|android/i.test(navigator.userAgent)) document.getElementById("touch-controls")?.classList.remove("hidden");
}

// Debug
window.render_game_to_text = () => JSON.stringify({ phase: game.phase, wave: game.wave, score: Math.floor(game.score), timer: game.timer.toFixed(1), player: { x: Math.floor(game.player.x), y: Math.floor(game.player.y), grounded: game.player.grounded, onLadder: game.player.onLadder }, cores: game.level ? `${game.level.cores.filter(c=>c.collected).length}/${game.level.cores.length}` : "N/A", enemies: game.level?.enemies.length || 0, ladders: game.level?.ladders.length || 0 });

// ═══════════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════════
window.addEventListener("resize", resizeGame);
window.addEventListener("orientationchange", resizeGame);
// Auto-start in fake fullscreen so game fills the available space immediately
_fakeFSActive = true;
resizeGame();
if (TEST_MODE) { ui.connectBtn.textContent = "Test Mode"; ui.connectBtn.disabled = true; ui.startBtn.disabled = false; setStatus("Test mode. Press Start Game."); }
setupBackpack(); setupTouch(); initLeaderboard(); resetToMenu(); detectWallet();
requestAnimationFrame(loop);
