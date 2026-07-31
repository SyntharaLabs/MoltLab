// ═══════════════════════════════════════════════════
//  MoltGunner Audio Engine
//  AI-generated SFX + Procedural Chiptune Music
//  5 unique level soundtracks, boss = same track faster
// ═══════════════════════════════════════════════════

let audioCtx = null;
let musicGain = null;
let sfxGain = null;
let musicPlaying = false;
let musicIntensity = 'normal'; // 'normal' | 'boss' | 'victory'

// Pre-loaded SFX buffers
const sfxBuffers = {};
const SFX_FILES = {
  shoot: 'sfx-shoot.mp3',
  spread: 'sfx-spread.mp3',
  laser: 'sfx-laser.mp3',
  hit: 'sfx-hit.mp3',
  explode: 'sfx-explode.mp3',
  jump: 'sfx-jump.mp3',
  pickup: 'sfx-pickup.mp3',
  death: 'sfx-death.mp3',
  victory: 'sfx-victory.mp3',
  bossWarn: 'sfx-boss-warn.mp3',
};

function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    musicGain = audioCtx.createGain();
    musicGain.gain.value = 0.22;
    musicGain.connect(audioCtx.destination);
    sfxGain = audioCtx.createGain();
    sfxGain.gain.value = 0.5;
    sfxGain.connect(audioCtx.destination);
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

// ── Load all SFX ──
export async function loadSFX() {
  const ac = getAudioCtx();
  const baseUrl = new URL('./', import.meta.url).href;
  const promises = Object.entries(SFX_FILES).map(async ([key, file]) => {
    try {
      const resp = await fetch(baseUrl + file);
      if (!resp.ok) return;
      const buf = await resp.arrayBuffer();
      sfxBuffers[key] = await ac.decodeAudioData(buf);
    } catch (e) { console.warn(`SFX load failed: ${key}`, e); }
  });
  await Promise.all(promises);
  console.log('[Audio] SFX loaded:', Object.keys(sfxBuffers).join(', '));
}

// ── Play SFX ──
export function playSFX(name, volume = 1) {
  const ac = getAudioCtx();
  const buf = sfxBuffers[name];
  if (!buf) { playOscSFX(name); return; }
  const src = ac.createBufferSource();
  src.buffer = buf;
  const g = ac.createGain();
  g.gain.value = volume * 0.5;
  src.connect(g).connect(sfxGain);
  src.start();
}

// ── Oscillator fallback SFX ──
function playOscSFX(name) {
  const ac = getAudioCtx();
  const osc = (freq, dur, type = 'square', vol = 0.07) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.value = vol; g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    o.connect(g).connect(sfxGain); o.start(); o.stop(ac.currentTime + dur);
  };
  switch (name) {
    case 'shoot': {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(520, ac.currentTime);
      o.frequency.exponentialRampToValueAtTime(120, ac.currentTime + 0.08);
      g.gain.setValueAtTime(0.15, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.09);
      o.connect(g).connect(sfxGain); o.start(); o.stop(ac.currentTime + 0.09);
      break;
    }
    case 'spread': {
      [0, 0.03, 0.06].forEach((delay, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(700-i*60, ac.currentTime+delay);
        o.frequency.exponentialRampToValueAtTime(200, ac.currentTime+delay+0.1);
        g.gain.setValueAtTime(0.13, ac.currentTime+delay);
        g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime+delay+0.12);
        o.connect(g).connect(sfxGain); o.start(ac.currentTime+delay); o.stop(ac.currentTime+delay+0.12);
      });
      break;
    }
    case 'laser': {
      const t = ac.currentTime;
      const o1 = ac.createOscillator(), g1 = ac.createGain();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(300, t);
      o1.frequency.exponentialRampToValueAtTime(1200, t + 0.04);
      o1.frequency.exponentialRampToValueAtTime(400, t + 0.1);
      g1.gain.setValueAtTime(0.12, t);
      g1.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o1.connect(g1).connect(sfxGain); o1.start(); o1.stop(t + 0.12);
      const o2 = ac.createOscillator(), g2 = ac.createGain();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(600, t + 0.02);
      o2.frequency.exponentialRampToValueAtTime(200, t + 0.1);
      g2.gain.setValueAtTime(0.06, t + 0.02);
      g2.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o2.connect(g2).connect(sfxGain); o2.start(t + 0.02); o2.stop(t + 0.12);
      break;
    }
    case 'hit': osc(150,0.1,'sawtooth',0.08); break;
    case 'explode': osc(50,0.4,'sawtooth',0.09); osc(35,0.5,'square',0.06); break;
    case 'jump': osc(350,0.05,'square',0.04); break;
    case 'pickup': osc(800,0.07,'sine',0.06); setTimeout(()=>osc(1000,0.08,'sine',0.05),80); break;
    case 'death': osc(100,0.5,'sawtooth',0.15); osc(60,0.6,'square',0.12); break;
    case 'victory': osc(600,0.12,'square',0.08); setTimeout(()=>osc(750,0.12),150); setTimeout(()=>osc(900,0.25),300); break;
    case 'bossWarn': osc(70,0.4,'sawtooth',0.15); osc(50,0.5,'square',0.12); break;
  }
}

// ═══════════════════════════════════════════════
//  PROCEDURAL CHIPTUNE MUSIC — 5 UNIQUE LEVELS
//  Boss battles = same track, 1.4x faster
// ═══════════════════════════════════════════════

const NOTES = { C:261.63, D:293.66, E:329.63, F:349.23, G:392.00, A:440.00, B:493.88 };
function noteFreq(note, octave) {
  const base = NOTES[note[0]];
  if (!base) return 440;
  let freq = base * Math.pow(2, octave - 4);
  if (note.includes('#')) freq *= Math.pow(2, 1/12);
  if (note.includes('b')) freq /= Math.pow(2, 1/12);
  return freq;
}

// ═══ LEVEL 1: NEON JUNGLE — Driving jungle beat, tribal drums, adventurous melody ═══
// Key: Am, Feel: Adventurous, determined, pushing forward through the jungle
const TRACK_1 = {
  bpm: 145,
  bass: [{n:'A',o:2,b:2},{n:'A',o:2,b:2},{n:'F',o:2,b:2},{n:'G',o:2,b:2},
         {n:'A',o:2,b:2},{n:'C',o:3,b:2},{n:'F',o:2,b:2},{n:'E',o:2,b:2}],
  arp: [['A','C','E'],['A','E','C'],['F','A','C'],['G','B','D'],
        ['A','C','E'],['C','E','G'],['F','A','C'],['E','G','B']],
  melody: ['E5','E5','-','G5','A5','-','G5','E5','C5','D5','E5','-','D5','C5','A4','-',
           'A4','C5','E5','-','D5','E5','G5','-','A5','G5','E5','D5','C5','-','A4','-'],
  drumPattern: [1,0,2,0, 1,0,2,1, 1,0,2,0, 1,1,2,0], // 1=kick, 2=snare
};

// ═══ LEVEL 2: JUNGLE CANOPY — Lighter, bouncy, higher register, airy ═══
// Key: C, Feel: Elevated, playful but tense, swinging between platforms
const TRACK_2 = {
  bpm: 155,
  bass: [{n:'C',o:2,b:2},{n:'G',o:2,b:2},{n:'A',o:2,b:2},{n:'F',o:2,b:2},
         {n:'C',o:2,b:2},{n:'E',o:2,b:2},{n:'F',o:2,b:2},{n:'G',o:2,b:2}],
  arp: [['C','E','G'],['G','B','D'],['A','C','E'],['F','A','C'],
        ['C','E','G'],['E','G','B'],['F','A','C'],['G','B','D']],
  melody: ['G5','E5','C5','E5','G5','-','A5','G5','E5','D5','C5','-','D5','E5','G5','-',
           'A5','G5','E5','-','C5','D5','E5','G5','A5','-','G5','E5','D5','C5','-','-'],
  drumPattern: [1,0,2,0, 0,0,2,1, 1,0,2,0, 0,1,2,0],
};

// ═══ LEVEL 3: JUNGLE RIVER — Flowing, rhythmic like water, minor key ═══
// Key: Dm, Feel: Rushing forward, danger beneath, constant momentum
const TRACK_3 = {
  bpm: 150,
  bass: [{n:'D',o:2,b:2},{n:'D',o:2,b:1},{n:'F',o:2,b:1},{n:'A',o:2,b:2},{n:'G',o:2,b:2},
         {n:'D',o:2,b:2},{n:'Bb',o:1,b:2},{n:'C',o:2,b:2},{n:'A',o:1,b:2}],
  arp: [['D','F','A'],['D','A','F'],['F','A','D'],['A','D','F'],
        ['G','Bb','D'],['D','F','A'],['Bb','D','F'],['C','E','G'],['A','C','E']],
  melody: ['A4','D5','F5','A5','G5','F5','E5','D5','A4','-','D5','F5','E5','D5','C5','-',
           'D5','F5','G5','A5','Bb5','A5','G5','F5','E5','D5','C5','D5','E5','F5','D5','-'],
  drumPattern: [1,0,2,1, 0,1,2,0, 1,0,2,1, 0,0,2,1],
};

// ═══ LEVEL 4: ANCIENT TEMPLE — Mysterious, heavy, ominous descending patterns ═══
// Key: Em, Feel: Foreboding, ancient power, echoing stone chambers
const TRACK_4 = {
  bpm: 130,
  bass: [{n:'E',o:2,b:4},{n:'C',o:2,b:4},{n:'D',o:2,b:2},{n:'B',o:1,b:2},{n:'A',o:1,b:4}],
  arp: [['E','G','B'],['E','B','G'],['C','E','G'],['C','G','E'],
        ['D','F#','A'],['B','D','F#'],['A','C','E'],['A','E','C']],
  melody: ['B4','B4','-','A4','G4','F#4','E4','-','G4','A4','B4','-','C5','B4','A4','G4',
           'E4','-','F#4','G4','A4','B4','C5','D5','E5','-','D5','C5','B4','A4','G4','-'],
  drumPattern: [1,0,0,2, 0,0,1,0, 0,2,0,0, 1,0,2,0],
};

// ═══ LEVEL 5: VOLCANIC RIFT — Intense, fast, aggressive, chromatic ═══
// Key: F#m, Feel: Frantic, dangerous, heat and urgency, final challenge
const TRACK_5 = {
  bpm: 170,
  bass: [{n:'F#',o:2,b:1},{n:'F#',o:2,b:1},{n:'A',o:2,b:1},{n:'F#',o:2,b:1},
         {n:'E',o:2,b:1},{n:'D',o:2,b:1},{n:'C#',o:2,b:2},
         {n:'F#',o:2,b:1},{n:'F#',o:2,b:1},{n:'B',o:2,b:1},{n:'A',o:2,b:1},
         {n:'G',o:2,b:1},{n:'F#',o:2,b:1},{n:'E',o:2,b:2}],
  arp: [['F#','A','C#'],['F#','C#','A'],['A','C#','E'],['F#','A','C#'],
        ['E','G','B'],['D','F#','A'],['C#','E','G#'],['C#','F#','A'],
        ['F#','A','C#'],['F#','C#','A'],['B','D','F#'],['A','C#','E'],
        ['G','B','D'],['F#','A','C#'],['E','G#','B'],['E','A','C#']],
  melody: ['C#5','F#5','A5','C#6','A5','F#5','E5','F#5','D5','E5','F#5','A5','G5','F#5','E5','D5',
           'F#5','A5','B5','A5','F#5','E5','D5','C#5','D5','E5','F#5','G5','A5','B5','C#6','-'],
  drumPattern: [1,0,2,1, 1,0,2,1, 1,1,2,0, 1,0,2,1],
};

const TRACKS = [null, TRACK_1, TRACK_2, TRACK_3, TRACK_4, TRACK_5];

function getTrack() {
  const lvl = ((musicLevel - 1) % 5) + 1;
  return TRACKS[lvl] || TRACK_1;
}

function parseMelodyNote(s) {
  if (!s || s === '-') return null;
  const m = s.match(/^([A-G]#?b?)(\d)$/);
  if (!m) return null;
  return noteFreq(m[1], parseInt(m[2]));
}

function parseBassNote(n) {
  let freq = noteFreq(n[0], 2);
  if (n.includes('#')) freq *= Math.pow(2, 1/12);
  if (n.includes('b')) freq /= Math.pow(2, 1/12);
  return freq;
}

let musicScheduler = null;
let musicBeat = 0;
let musicLevel = 1;

export function startMusic() {
  if (musicPlaying) return;
  const ac = getAudioCtx();
  musicPlaying = true;
  musicBeat = 0;

  function scheduleBeat() {
    if (!musicPlaying) return;
    const track = getTrack();
    // Boss = same track, 1.4x faster
    const bpm = musicIntensity === 'boss' ? Math.round(track.bpm * 1.4) : track.bpm;
    const beatDur = 60 / bpm;
    const now = ac.currentTime;
    
    const bass = track.bass;
    const arps = track.arp;
    const melody = track.melody;
    const drums = track.drumPattern;
    const isBoss = musicIntensity === 'boss';

    // Total bass beats in loop
    const totalBassBeats = bass.reduce((s, b) => s + b.b, 0);
    const loopBeat = musicBeat % totalBassBeats;

    // ── Bass (sawtooth, low) ──
    let accum = 0;
    for (const b of bass) {
      if (loopBeat >= accum && loopBeat < accum + b.b) {
        if (loopBeat === accum) {
          let freq = parseBassNote(b.n);
          freq *= Math.pow(2, b.o - 2); // adjust octave
          const o = ac.createOscillator(), g = ac.createGain();
          o.type = 'sawtooth'; o.frequency.value = freq;
          const vol = isBoss ? 0.16 : 0.12;
          g.gain.value = vol;
          g.gain.exponentialRampToValueAtTime(0.02, now + beatDur * b.b * 0.85);
          o.connect(g).connect(musicGain);
          o.start(now); o.stop(now + beatDur * b.b);
          
          // Sub bass for weight
          const sub = ac.createOscillator(), sg = ac.createGain();
          sub.type = 'sine'; sub.frequency.value = freq / 2;
          sg.gain.value = isBoss ? 0.1 : 0.06;
          sg.gain.exponentialRampToValueAtTime(0.005, now + beatDur * b.b * 0.8);
          sub.connect(sg).connect(musicGain);
          sub.start(now); sub.stop(now + beatDur * b.b);
        }
        break;
      }
      accum += b.b;
    }

    // ── Arpeggio (square, mid — characteristic chiptune sound) ──
    const arpIdx = Math.floor(loopBeat / Math.max(1, totalBassBeats / arps.length)) % arps.length;
    const arpNotes = arps[arpIdx];
    const arpNote = arpNotes[musicBeat % arpNotes.length];
    if (arpNote) {
      let freq = parseBassNote(arpNote);
      freq *= 4; // octave 4
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square'; o.frequency.value = freq;
      const vol = isBoss ? 0.055 : 0.04;
      g.gain.value = vol;
      g.gain.exponentialRampToValueAtTime(0.005, now + beatDur * 0.75);
      o.connect(g).connect(musicGain);
      o.start(now); o.stop(now + beatDur * 0.8);
    }

    // ── Melody (triangle, high — clear and cutting) ──
    const melIdx = musicBeat % melody.length;
    const melFreq = parseMelodyNote(melody[melIdx]);
    if (melFreq) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.value = melFreq;
      const vol = isBoss ? 0.08 : 0.06;
      g.gain.value = vol;
      g.gain.exponentialRampToValueAtTime(0.008, now + beatDur * 0.8);
      o.connect(g).connect(musicGain);
      o.start(now); o.stop(now + beatDur * 0.85);
      
      // Boss: add slight detune layer for intensity
      if (isBoss) {
        const o2 = ac.createOscillator(), g2 = ac.createGain();
        o2.type = 'square'; o2.frequency.value = melFreq * 1.003; // slight detune
        g2.gain.value = 0.025;
        g2.gain.exponentialRampToValueAtTime(0.003, now + beatDur * 0.7);
        o2.connect(g2).connect(musicGain);
        o2.start(now); o2.stop(now + beatDur * 0.75);
      }
    }

    // ── Drums ──
    const drumIdx = musicBeat % drums.length;
    const drumHit = drums[drumIdx];
    
    // Kick
    if (drumHit === 1 || (isBoss && drumHit === 2 && musicBeat % 4 === 0)) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; 
      o.frequency.setValueAtTime(isBoss ? 180 : 150, now);
      o.frequency.exponentialRampToValueAtTime(30, now + 0.1);
      g.gain.value = isBoss ? 0.25 : 0.2; 
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      o.connect(g).connect(musicGain);
      o.start(now); o.stop(now + 0.13);
    }
    
    // Snare
    if (drumHit === 2) {
      const bufSize = ac.sampleRate * 0.06;
      const noiseBuf = ac.createBuffer(1, bufSize, ac.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * 0.6;
      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      const g = ac.createGain();
      g.gain.value = isBoss ? 0.16 : 0.12; 
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      src.connect(g).connect(musicGain);
      src.start(now); src.stop(now + 0.09);
      // Snare body
      const o = ac.createOscillator(), sg = ac.createGain();
      o.type = 'triangle'; o.frequency.value = 200;
      o.frequency.exponentialRampToValueAtTime(80, now + 0.05);
      sg.gain.value = 0.08; sg.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      o.connect(sg).connect(musicGain);
      o.start(now); o.stop(now + 0.06);
    }
    
    // Hi-hat (every beat, lighter on off-beats)
    {
      const isOnBeat = musicBeat % 2 === 0;
      const bufSize = ac.sampleRate * (isOnBeat ? 0.025 : 0.015);
      const noiseBuf = ac.createBuffer(1, bufSize, ac.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * 0.15;
      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      const hp = ac.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 9000;
      const g = ac.createGain();
      g.gain.value = isOnBeat ? 0.09 : 0.04;
      g.gain.exponentialRampToValueAtTime(0.001, now + (isOnBeat ? 0.035 : 0.02));
      src.connect(hp).connect(g).connect(musicGain);
      src.start(now); src.stop(now + (isOnBeat ? 0.035 : 0.02));
    }
    
    // Boss: extra double-time kick hits for urgency
    if (isBoss && musicBeat % 2 === 1) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = 80;
      o.frequency.exponentialRampToValueAtTime(25, now + 0.06);
      g.gain.value = 0.08; g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      o.connect(g).connect(musicGain);
      o.start(now); o.stop(now + 0.07);
    }

    musicBeat++;
    musicScheduler = setTimeout(scheduleBeat, beatDur * 1000 * 0.95);
  }

  scheduleBeat();
}

export function stopMusic() {
  musicPlaying = false;
  if (musicScheduler) { clearTimeout(musicScheduler); musicScheduler = null; }
}

export function setMusicIntensity(mode) {
  musicIntensity = mode;
  // When switching to boss, restart to pick up the tempo change immediately
  if (mode === 'boss' && musicPlaying) {
    stopMusic();
    startMusic();
  }
}

export function setMusicLevel(lvl) {
  const wasPlaying = musicPlaying;
  if (wasPlaying) stopMusic();
  musicLevel = lvl || 1;
  if (wasPlaying) startMusic();
}

export function getMusicLevel() {
  const t = getTrack();
  return { bpm: t.bpm, bossBpm: Math.round(t.bpm * 1.4) };
}

export function setMusicVolume(vol) {
  if (musicGain) musicGain.gain.value = vol;
}

export function setSFXVolume(vol) {
  if (sfxGain) sfxGain.gain.value = vol;
}
