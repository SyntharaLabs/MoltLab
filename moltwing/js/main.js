import {
  W as B,
  H as G,
  LEVEL_EVENTS as C,
  PRE_BOSS_END as mt,
  WORLD_SPEED as y,
  ARCADE_TEMPO as Ni,
  enemyBaseHp as Ei,
  enemyMoveFactor as Hi,
  generatedApproachSpeed as generatedSpeed,
  surfaceAttackLane as surfaceLane,
  reenterGeneratedEnemyInPlace as reenterGeneratedEnemy,
  createGunHeatState as createGunHeat,
  gunCanFire as gunReady,
  registerGunShotInPlace as registerGunShot,
  advanceGunHeatInPlace as coolGunHeat,
  PLAYER_TARGET_SPEED as dt,
  RUN_SEED as ze,
  LANDMARKS as ht,
  MOTION_SPEEDS as pt,
  authoredRightEdgeX as incomingX,
  encounterPlacements as ft,
  mulberry32 as ce,
  clamp as gt,
  hit as N,
  resetEnemyBodyOffsetInPlace as resetEnemyBody,
  separateEnemyBodiesInPlace as separateEnemies,
  advanceWingCohesionInPlace as coordinateWings,
  ENEMY_RENDER_SIZES as enemyRenderSizes,
  GENERATED_COMBAT_BOUNDS as generatedCombatBounds,
  clampEnemyVisualY as clampEnemyVisual,
  bossPhase as yt,
  bossPhaseTransition as bt,
  hostileCanAttack as Be,
  enemyEmitterOrigin as vt,
  advanceEnemyAttack as xt,
  advancePairedAttackInPlace as St,
  advanceArcLancerInPlace as Et,
  advancePhaseHaloInPlace as phaseHaloStep,
  advanceCoilViperInPlace as coilViperStep,
  advanceCoilPulseInPlace as coilPulseStep,
  advanceForkHunterInPlace as forkHunterStep,
  forkHunterSlug as makeForkSlug,
  advanceOrbitRazorInPlace as orbitRazorStep,
  orbitRazorBlade as makeOrbitBlade,
  advanceOrbitBladeInPlace as orbitBladeStep,
  advanceNullSeedInPlace as nullSeedStep,
  nullSowerBurst as nullSeedBurst,
  bossEmitterOrigin as kt,
  advanceBossAttack as It,
  selectSeekerTargetFromLists as wt,
  steerSeeker as Tt,
  seekerTrailSample as At,
  seekerTrailHasRoom as Ct,
  applyBossHit as Mt,
  bossHitScore as bossScore,
  startTerminal as qe,
  advanceTerminal as Lt,
  terminalFinishAction as Li,
  listHasRoom as P,
  advanceParticlesInPlace as Rt,
  compactInPlace as q,
  applyDamage as Nt,
  applyWeaponPickup as weaponPickup,
  collectWeaponProgressInPlace as collectWeaponProgress,
  weaponProgressDropForEnemyKill as weaponDropForKill,
  grantMissileAmmoInPlace as grantMissileAmmo,
  consumeMissileAmmoInPlace as consumeMissileAmmo,
  missileAmmoDropForLevelKill as missileAmmoDropForKill,
  powerupDropForEnemyKill as powerupDropForKill,
  playerShotDamage as shotDamage,
  advancePlayerProjectileInPlace as advancePlayerProjectile,
  consumeBossHitInPlace as consumeBossHit,
  weaponDisplayName as weaponName,
  advanceWeaponBoostInPlace as weaponBoostStep,
  selectAnchorTarget as anchorTarget,
  anchorProtectedDamage as anchorDamage,
  advanceBulwarkGuardInPlace as advanceBulwarkGuard,
  advanceWardenAnchorInPlace as advanceWarden,
  collectX1xStreakInPlace as x1xCollect,
  advanceX1xStreakInPlace as x1xStep,
  createWaveReady as createCanonicalWaveReady,
  advanceWaveReadyInPlace as advanceCanonicalWaveReady,
  X1X_ACTIVE_CAP,
  x1xAmbientDropPlan as ambientX1xPlan,
  queueX1xEnemyDropInPlace as queueX1xDrop,
  releaseX1xEnemyDropsInPlace as releaseX1xDrops,
  createX1xLevelChallenge as createX1xChallenge,
  advanceX1xDropBudgetInPlace as x1xDropStep,
  collectX1xForLevelInPlace as collectLevelX1x,
  loseX1xForLevelInPlace as loseLevelX1x,
  settleX1xLevelBonus as settleLevelX1x,
  seekerWarningAllowed as zt,
  recordDamageCause as Bt,
  clearDamageCause as qt,
  readBestScore as ue,
  settleRunResult as Ft,
  phaseForTime as Wt,
  advanceWorldDistance as Ht,
  approachVelocity as We,
  heroFramePlacement as He,
  heroMuzzleOrigin as Ut,
  selectHeroFrame as Ue,
  heroThrusterOrigin as me,
  projectileSpawn as Ve,
  clampPlayerToVisual as _e,
  clampPickupReachY,
  actionHeld as de,
  createBoostState as Vt,
  advanceBoostStateInPlace as _t,
  desiredPropulsionVelocity as Pi,
  advanceTrailEmitterInPlace as $t,
  emitMovementTrail as he,
  emitBoostPoof as fi,
  advanceMovementTrailsInPlace as Yt,
  createChainState as Ge,
  registerChainKill as Kt,
  advanceChainInPlace as jt,
  resetChain as $e,
  scoreAward as pe,
  createArcadeScoreBurst,
  advanceArcadeScoreBurstsInPlace,
  enemyUsesRangedAttack as Xt,
  setBanner as Qt,
  advanceBanner as Zt,
  respawnFollowupPrompt as respawnFollowup,
  clampEnemyReachY as fe,
  enemyCenterReachRange as ea,
  landmarkPreviewDistance as ta,
  combatFeedbackProfile as aa,
  advanceEnemyDamageInPlace as ra,
  deathFeedbackProfile as na,
  criticalWarningTransition as sa,
  createDashImpactParts,
  stampEnemyProjectile,
  createPixelDeathChunks as ia,
  advancePixelDeathChunksInPlace as Ye,
  syncPreviousPosition as M,
  capturePreviousPositions as oa,
  boostActivationBurst as la,
  resetBoostActivation as ge,
} from "./logic.js?v=arcade-combo-v20";
import { AudioEngine as ca } from "./audio.js?v=mobile-progressive-audio-v3";
import {
  createRefreshTracker as createDisplayCadence,
  observeRefreshFrameInPlace as observeDisplayFrame,
  cadenceRenderAlpha as displayRenderAlpha,
} from "./frame-pacing.js";
import { combineGameInput, createGamepadInput } from "./gamepad.js";
import {
  createDashState,
  resetDashForLevelInPlace,
  beginDashInPlace,
  advanceDashInPlace,

  collectDashPathHits,
  dashPathHitsEntity,
  dashBossDamage,
  dashIsSafe,
  grantDashInPlace,
  shouldDropDashPickupInPlace,
} from "./dash.js?v=arcade-combo-v20";
import {
  createAimState,
  resetAimFromPlayerInPlace,
  advanceAimFromStickInPlace,
  setAimFromPointerInPlace,
} from "./aim.js";
import {
  advanceCopiedTimeline,
  advanceFormationDirector,
  buildFormationSchedule,
  buildLevelOneChoreographySchedule,
  advancePressureStream,
  campaignEntryX,
  campaignHandoffClock,
  createCopiedTimeline,
  createFormationDirector,
  formationMemberPose,
  formationReleaseEligibleAt,
  formationSpecialistPayload,
  inheritFormationProjectileOwner,
} from "./formations.js";
import { launchWithWallet } from "./wallet.js?v=desktop-launch-v2";
import { render as ua, prepareEnemySilhouettes } from "./render.js?v=mobile-direct-dash-v1";
import { syncPortraitCamera, syncPortraitHud } from "./portrait-camera.js?v=mobile-boss-health-v15";
import { loadInitialAssets as ma, loadDeferredAssets } from "./assets.js?v=mobile-progressive-assets-v1";
import { createLaunchReadinessQueue } from "./mobile-launch-readiness.js?v=mobile-launch-queue-v1";
import { mapJoystickPointer } from "./touch-controls.js?v=mobile-touch-v1";
import {
  BOSS_VARIANTS as ye,
  createProgression as be,
  generateLevelSchedule as da,
  beginNextLevel as ha,
  markLevelClear as pa,
  difficultyForLevel as fa,
  enemyHealthForLevel,
  applyPowerup as ga,
  advancePowerups as ya,
  absorbDamage as ba,
  splitterChildren as va,
  bulwarkDamage as xa,
  predictiveAim as Sa,
  bossMotion as bossMove,
  BOSS_RECOVERY_WINDOW,
  bossHealthForLevel as bossHealth,
  bossProjectiles as bossShots,
  bossPatternForLevel as bossPlan,
  advanceBossCycle as bossCycle,
  bossWeakPoint as bossWeak,
  bossWeakPointDamage as weakDamage,
  bossWeakPointHit as weakHit,
  bossWeakPointApproach as weakApproach,
  hostileProjectileCanDamage as hostileCanDamage,
  emptyAnnouncement as ve,

  bossAnnouncement as $,
  criticalAnnouncement as Ke,
  advanceAnnouncementInPlace as Ia,
  encounterPhaseReady as encounterReady,
} from "./waves.js?v=arcade-combo-v20";
const xe = document.querySelector("#game"),
  mouseReticle = document.querySelector("#mouse-reticle"),
  portraitHud = document.querySelector("#portrait-hud"),
  Y = xe.getContext("2d");
const touchDeck = document.querySelector("#touch");
for (const eventName of ["contextmenu", "selectstart", "dragstart"])
  touchDeck.addEventListener(eventName, (event) => event.preventDefault());
Y.imageSmoothingEnabled = !1;
const u = new ca((t) => {
    const a = document.querySelector("#mute"),
      m = document.querySelector("#music-toggle"),
      r = document.querySelector("#audio-status");
    ((a.textContent = t.button),
      (a.ariaLabel = t.label),
      (a.title = t.label),
      (m.textContent = t.musicButton),
      (m.ariaLabel = t.musicLabel),
      (m.title = t.musicLabel),
      m.setAttribute("aria-pressed", String(t.musicPressed)),
      (r.textContent = t.status));
  }),
  b = {};
let E = ce(ze),
  s = new URLSearchParams(location.search).get("preview"),
  wa =
    s === "performancebusy" ||
    new URLSearchParams(location.search).has("qaPerf"),
  T = !0;
function je(t) {
  try {
    return localStorage.getItem(t);
  } catch {
    return null;
  }
}
function Ta(t, a) {
  try {
    localStorage.setItem(t, a);
  } catch {}
}
const mobileVisualBudget = matchMedia("(max-width:700px)").matches;
const Xe = matchMedia("(prefers-reduced-motion: reduce)"),
  Qe = je("moltwing-reduced-motion"),
  Aa = Qe === null ? Xe.matches : Qe === "true",
  Ze = 80,
  Ca = 180,
  Se = mobileVisualBudget ? 210 : 260,
  e = {
    ctx: Y,
    started: !1,
    paused: !1,
    status: "title",
    time: 0,
    worldDistance: 0,
    scroll: 0,
    score: 0,
    bestScore: ue(localStorage),
    act: 0,
    zone: "CONTAINMENT BREAK",
    banner: 0,
    bannerText: "",
    bannerPriority: 0,
    announcement: ve(),
    waveReady: null,
    eventIndex: 0,
    shake: 0,
    flash: 0,
    hullFlash: 0,
    readyPulse: 0,
    chainPulse: 0,
    chain: Ge(),
    x1xStreak: { count: 0, remaining: 0, best: 0 },
    x1xLevel: createX1xChallenge(0),
    x1xDropQueue: [],
    x1xBonus: null,
    objective: null,
    encounteredTypes: [],
    progression: be(),
    freeze: 0,
    reducedMotion: Aa,
    mobileDirectDash: mobileVisualBudget,
    player: null,
    dash: createDashState(1),
    aim: createAimState({ x: 130, y: 270 }, { left: 0, right: B, top: 0, bottom: G }),
    enemies: [],
    pbullets: [],
    ebullets: [],
    enemyProjectileSerial: 0,
    pickups: [],
    hazards: [],
    particles: [],
    scoreBursts: [],
    movementTrails: [],
    deathChunks: [],
    deathElapsed: 0,
    boss: null,
    muzzle: 0,
    tutorial: 0,
    terminal: null,
    runGeneration: 0,
    results: null,
    enemiesDestroyed: 0,
    levelEnemiesDestroyed: 0,
    missileAmmoDropsThisLevel: 0,
    damageTaken: 0,
    livesLost: 0,
    lastDamageCause: null,
    readyCueIssued: !1,
    respawnTeachingPending: !1,
    seekerWarningAt: -1,
    criticalArmed: !0,
  },
  S = ["CONTAINMENT BREAK", "SECURITY RUN", "FOLD BREACH"],
  F = new Float32Array(240),
  K = new Float32Array(240),
  j = new Float32Array(240);
const displayCadence = createDisplayCadence();
let X = 0,
  W = 0,
  Q = 0,
  Z = 0,
  J = 0,
  ee = 0,
  Ee = performance.now(),
  ke = 0,
  Ie = !1;
(Object.defineProperty(window, "__moltwingPerf", {
  configurable: !1,
  get() {
    const t = (l, o) => {
        const m = Array.from(l.subarray(0, o)).sort((h, v) => h - v),
          c = (h) =>
            m.length
              ? m[Math.min(m.length - 1, Math.floor((m.length - 1) * h))]
              : 0;
        return {
          sampleCount: o,
          median: c(0.5),
          p95: c(0.95),
          max: m.at(-1) || 0,
        };
      },
      a = t(F, W),
      r = t(K, Z),
      i = t(j, ee);
    return {
      url: location.href,
      state: e.status,
      sampleCount: a.sampleCount,
      median: a.median,
      p95: a.p95,
      max: a.max,
      raf: a,
      simulation: r,
      render: i,
      displayHz: displayCadence.hz,
      displayIntervalMs: displayCadence.intervalMs,
      displayFramesPerStep: (1000 / 60) / displayCadence.intervalMs,
      backing: { width: xe.width, height: xe.height },
      renderAlpha: ke,
      lives: e.player?.lives ?? 0,
      terminalKind: e.terminal?.kind || null,
      deathChunks: e.deathChunks.length,
      level: e.progression.level,
      internalWave: e.progression.wave,
      score: e.score,
      shards: e.player?.shards ?? 0,
      counts: {
        enemies: e.enemies.length,
        playerBullets: e.pbullets.length,
        enemyBullets: e.ebullets.length,
        pickups: e.pickups.length,
        hazards: e.hazards.length,
        particles: e.particles.length,
        trails: e.movementTrails.length,
      },
    };
  },
}));
function Ma() {
  return M({
    x: 130,
    y: 270,
    w: 34,
    h: 18,
    vx: 0,
    vy: 0,
    hp: 5,
    maxHp: 5,
    lives: 3,
    inv: 2.4,
    shot: 0,
    missile: 0,
    missileAmmo: 0,
    upgrades: [],
    shards: 0,
    weaponBoost: null,
    weaponBoostTime: 0,
    shieldCell: !1,
    shieldHits: 0,
    overdrive: 0,
    alive: !0,
    recoil: 0,
    verticalIntentTime: 0,
    trailClock: 0,
    ...createGunHeat(),
    ...Vt(),
    boostKick: 0,
    boostLatch: !1,
    boostAudioCue: !1,
  });
}
function disarmTitleMusic() {
  (document.removeEventListener("pointerdown", startTitleMusicOnGesture, !0),
    document.removeEventListener("keydown", startTitleMusicOnGesture, !0));
}
function armTitleMusic() {
  (document.addEventListener("pointerdown", startTitleMusicOnGesture, !0),
    document.addEventListener("keydown", startTitleMusicOnGesture, !0));
}
function startTitleMusicOnGesture() {
  disarmTitleMusic();
  if (e.started) return;
  u.prime();
  u.startTitle().then((t) => {
    if (!t && !e.started) armTitleMusic();
  });
}
const launchButton = document.querySelector("#launch");
function renderLaunchReadiness(state) {
  launchButton.removeAttribute("aria-busy");
  if (state === "loading") {
    launchButton.disabled = false;
    launchButton.setAttribute("aria-busy", "true");
    launchButton.textContent = "TAP TO START · LOADING WAVE 1…";
  } else if (state === "queued") {
    launchButton.disabled = false;
    launchButton.setAttribute("aria-busy", "true");
    launchButton.textContent = "START REQUESTED · LOADING WAVE 1…";
  } else if (state === "ready") {
    launchButton.disabled = false;
    launchButton.textContent = "LAUNCH MOLTWING";
  } else if (state === "launching") {
    launchButton.disabled = true;
    launchButton.setAttribute("aria-busy", "true");
    launchButton.textContent = "OPENING WALLET APPROVAL…";
  } else if (state === "launched") {
    launchButton.disabled = true;
    launchButton.textContent = "LAUNCH MOLTWING";
  } else if (state === "failed") {
    launchButton.disabled = true;
    launchButton.textContent = "LOCAL LOAD FAILED";
  }
}
const launchReadiness = createLaunchReadinessQueue({
  prime: () => u.prime(),
  launch: () => La(),
  isStarted: () => e.started,
  render: renderLaunchReadiness,
  onError: (error) => {
    console.error(error);
    document.querySelector("#asset-error").textContent = `LAUNCH ERROR // ${error.message}`;
  },
});
launchButton.onclick = () => launchReadiness.request();

let deferredCampaignPromise = null;
function hydrateDeferredCampaign() {
  if (!deferredCampaignPromise) {
    deferredCampaignPromise = Promise.all([loadDeferredAssets(e.assets), u.loadDeferred()])
      .then(([assets, audioReady]) => {
        if (!audioReady) throw new Error("later-wave audio could not be loaded");
        e.assets = assets;
        prepareEnemySilhouettes(e.assets);
        return true;
      })
      .catch((error) => {
        deferredCampaignPromise = null;
        throw error;
      });
  }
  return deferredCampaignPromise;
}
try {
  const [t, a] = await Promise.all([ma(), u.loadInitial()]);
  if (!a) throw new Error("required local audio could not be decoded");
  ((e.assets = t),
    prepareEnemySilhouettes(e.assets),
    (Y.imageSmoothingEnabled = !1),
    Y.drawImage(e.assets.background.acts[0].plate, 0, 0, B, G));
  void hydrateDeferredCampaign().catch((error) => console.warn("Deferred campaign load paused:", error));
  await launchReadiness.ready();
  if (!e.started) armTitleMusic();
} catch (t) {
  (console.error(t),
    (document.querySelector("#asset-error").textContent =
      `LOCAL ASSET ERROR // ${t.message}`),
    launchReadiness.fail(t));
}
function beginCanonicalWaveReady(level) {
  const ready = createCanonicalWaveReady(level),
    announcement = {
      kind: "wave-ready",
      title: "READY?!",
      subtitle: "BONUS: COLLECT 30 X1X CORES · 10× WAVE SCORE!",
      remaining: ready.duration,
      duration: ready.duration,
      audioId: level >= 1 && level <= WAVE_READY_LINES
        ? `wave-ready-${level}`
        : "announcer-ready",
      played: false,
      token: e.runGeneration * 100 + level,
    };
  e.waveReady = ready;
  R(announcement);
  return ready;
}
function te(skipCanonicalReady = false) {
  (u.stopBoost(),
    u.setSection("level1"),
    (E = ce(ze)),
    Object.assign(e, {
      status: "playing",
      paused: !1,
      time: 0,
      worldDistance: 0,
      pWorldDistance: 0,
      scroll: 0,
      score: 0,
      bestScore: ue(localStorage),
      act: 0,
      zone: S[0],
      banner: 4,
      bannerText: "MOVE WASD/ARROWS \xB7 FIRE SPACE/Z \xB7 BOOST LEFT SHIFT",
      bannerPriority: 1,
      announcement: ve(),
      waveReady: null,
      eventIndex: 0,
      shake: 0,
      flash: 0,
      hullFlash: 0,
      readyPulse: 0,
      chainPulse: 0,
      chain: Ge(),
      x1xStreak: { count: 0, remaining: 0, best: 0 },
      x1xLevel: createX1xChallenge(0),
      x1xDropQueue: [],
      x1xBonus: null,
      x1xAllAnnounced: !1,
      objective: null,
      encounteredTypes: [],
      progression: be(),
      freeze: 0,
      player: Ma(),
      dash: createDashState(1),
      aim: createAimState({ x: 130, y: 270 }, { left: 0, right: B, top: 0, bottom: G }),
      enemies: [],
      pbullets: [],
      ebullets: [],
      pickups: [],
      hazards: [],
      particles: [],
      scoreBursts: [],
      movementTrails: [],
      deathChunks: [],
      deathElapsed: 0,
      boss: null,
      muzzle: 0,
      tutorial: 0,
      terminal: null,
      runGeneration: e.runGeneration + 1,
      results: null,
      enemiesDestroyed: 0,
      levelEnemiesDestroyed: 0,
      missileAmmoDropsThisLevel: 0,
      damageTaken: 0,
      livesLost: 0,
      lastDamageCause: s === "gameover" ? "hostile-bullet" : null,
      readyCueIssued: !1,
      respawnTeachingPending: !1,
      seekerWarningAt: -1,
      criticalArmed: !0,
    }),
    (W = X = Z = Q = ee = J = 0),
    (Ie = !1),
    (Ee = performance.now()),
    s === "ready" &&
      ((e.player.shards = 4),
      (e.readyPulse = 2.2),
      (e.readyCueIssued = !0),
      g("SPREAD PROGRESS 4/4 · AUTO-INSTALLS", 3, "upgrade")),
    (p.fire = p.missile = p.boost = !1),
    (T = !0),
    document.querySelector("#end").classList.add("hidden"),
    (document.querySelector("#continue-purchase").hidden = true),
    document.querySelector("#next-level").classList.add("hidden"));
  syncPauseControl();
  if (!skipCanonicalReady) beginCanonicalWaveReady(1);
}
function continueCurrentLevel() {
  if (e.status !== "gameover") return false;
  const level = e.progression.level,
    score = e.score,
    bossesDefeated = e.progression.bossesDefeated,
    furthestLevel = e.progression.furthestLevel,
    upgrades = [...e.player.upgrades],
    shards = e.player.shards,
    missileAmmo = e.player.missileAmmo,
    maxHp = e.player.maxHp,
    enemiesDestroyed = e.enemiesDestroyed,
    damageTaken = e.damageTaken,
    livesLost = e.livesLost;
  te(true);
  Object.assign(e, { score, enemiesDestroyed, damageTaken, livesLost });
  e.x1xLevel = createX1xChallenge(score);
  Object.assign(e.player, { upgrades, shards, missileAmmo, maxHp, hp: maxHp, lives: 3, inv: 2.8 });
  if (level > 1) {
    const schedule = buildLevelOneChoreographySchedule(level);
    Object.assign(e.progression, {
      level,
      wave: 0,
      waveStartedAt: 0,
      bossesDefeated,
      levelTime: 0,
      levelSeed: schedule.seed,
      phase: "intro",
      introRemaining: 2.6,
      schedule,
      furthestLevel,
      nextAccepted: false,
      breatherRemaining: 0,
      breathersUsed: 0,
      copiedTimeline: null,
      prebossCleaned: false,
      bossWarningIssued: false,
    });
    u.setSection("level2");
  }
  resetDashForLevelInPlace(e.dash, e.progression.level);
  resetAimFromPlayerInPlace(e.aim, e.player, { left: 0, right: B, top: 0, bottom: G });
  g(`CONTINUE // LEVEL ${level}`, 2.5, "critical");
  return true;
}
async function purchaseCurrentLevelContinue() {
  if (e.status !== "gameover") return false;
  const level = e.progression.level;
  if (level === 1) return continueCurrentLevel();
  const service = window.__moltwingContinue;
  if (!service) return false;
  const result = await service.purchase(level);
  return result?.outcome === "confirmed" ? continueCurrentLevel() : false;
}
async function La() {
  u.prime();
  return await launchWithWallet({
    wallet: window.__moltwingWallet,
    rewards: window.__moltwingReward,
    requireWallet: !new URLSearchParams(window.location.search).has("perfectCoreTest"),
    requireRewards: !new URLSearchParams(window.location.search).has("perfectCoreTest"),
    onBlocked: (message) => {
      document.querySelector("#asset-error").textContent = message.toUpperCase();
    },
    onLaunch: async () => {
      if (!(await u.unlock())) {
        document.querySelector("#asset-error").textContent =
          "AUDIO UNAVAILABLE // ENABLE AUDIO TO LAUNCH";
        return;
      }
      document.querySelector("#asset-error").textContent = "";
      ((e.started = !0),
        document.querySelector("#start").classList.add("hidden"),
        te());
    },
  });
}
const pauseButton = document.querySelector("#pause");
function syncPauseControl() {
  pauseButton.textContent = e.paused ? "▶" : "Ⅱ";
  pauseButton.ariaLabel = e.paused ? "Resume" : "Pause";
  pauseButton.title = pauseButton.ariaLabel;
  pauseButton.setAttribute("aria-pressed", String(e.paused));
}
((document.querySelector("#restart").onclick = () => {
    if (window.__moltwingContinue?.isBusy()) return;
    (u.start(), te());
  }),
  (document.querySelector("#next-level").onclick = () =>
    e.status === "gameover" ? purchaseCurrentLevelContinue() : nt()),
  (pauseButton.onclick = () => Te()),
  (document.querySelector("#music-toggle").onclick = () => u.toggleMusic()),
  (document.querySelector("#mute").onclick = () => u.toggle()));
const ae = document.querySelector("#motion");
function we() {
  (ae.setAttribute("aria-pressed", String(e.reducedMotion)),
    (ae.ariaLabel = `Reduced motion ${e.reducedMotion ? "on" : "off"}`),
    (ae.textContent = e.reducedMotion ? "MOTION LOW" : "MOTION"));
}
(we(),
  (ae.onclick = () => {
    ((e.reducedMotion = !e.reducedMotion),
      Ta("moltwing-reduced-motion", String(e.reducedMotion)),
      (T = !0),
      we());
  }),
  Xe.addEventListener?.("change", (t) => {
    je("moltwing-reduced-motion") === null &&
      ((e.reducedMotion = t.matches), (T = !0), we());
  }));
function Te(t) {
  if (!e.started || e.status !== "playing") return;
  e.paused = t ?? !e.paused;
  if (e.paused) {
    u.stopBoost();
    clearCanvasMouseActions();
  }
  syncPauseControl();
  T = !0;
}
function setMouseReticle(event, active) {
  if (active) {
    mouseReticle.style.left = `${event.clientX}px`;
    mouseReticle.style.top = `${event.clientY}px`;
  }
  mouseReticle.classList.toggle("is-active", active);
  xe.classList.toggle("mouse-firing", active);
}
function syncMouseReticle(event) {
  const bounds = xe.getBoundingClientRect(),
    inside =
      event.clientX >= bounds.left &&
      event.clientX <= bounds.right &&
      event.clientY >= bounds.top &&
      event.clientY <= bounds.bottom,
    active = event.pointerType === "mouse" && inside && (p.fire || p.missile);
  setMouseReticle(event, active);
}
function clearCanvasMouseActions() {
  p.fire = p.missile = false;
  mouseReticle.classList.remove("is-active");
  xe.classList.remove("mouse-firing");
}
let dashRequested = false;
function requestTouchDash(event) {
  if (
    event.pointerType !== "touch" || !e.mobileDirectDash ||
    !e.started || e.status !== "playing" || e.paused ||
    e.dash?.charge <= 0
  ) return false;
  setAimFromPointerInPlace(e.aim, event, xe.getBoundingClientRect(), {
    left: 0,
    right: B,
    top: 0,
    bottom: G,
  });
  e.aim.source = "touch";
  dashRequested = true;
  T = true;
  event.preventDefault();
  return true;
}
function setCanvasMouseAction(event, active) {
  if (
    event.pointerType !== "mouse" ||
    !e.started ||
    e.status !== "playing" ||
    e.paused
  ) return false;
  setAimFromPointerInPlace(e.aim, event, xe.getBoundingClientRect(), {
    left: 0,
    right: B,
    top: 0,
    bottom: G,
  });
  if (event.button === 0) p.fire = active;
  else if (event.button === 2) p.missile = active;
  else return false;
  syncMouseReticle(event);
  return true;
}
xe.addEventListener("pointerdown", (event) => {
  if (e.paused) {
    Te(false);
    return;
  }
  if (requestTouchDash(event)) return;
  if (!setCanvasMouseAction(event, true)) return;
  event.preventDefault();
  xe.setPointerCapture?.(event.pointerId);
});
xe.addEventListener("pointermove", (event) => {
  if (event.pointerType === "mouse" && e.started && e.status === "playing" && !e.paused) {
    setAimFromPointerInPlace(e.aim, event, xe.getBoundingClientRect(), {
      left: 0,
      right: B,
      top: 0,
      bottom: G,
    });
    T = true;
  }
  if (p.fire || p.missile) syncMouseReticle(event);
});
xe.addEventListener("pointerup", (event) => {
  setCanvasMouseAction(event, false);
});
xe.addEventListener("pointercancel", clearCanvasMouseActions);
xe.addEventListener("lostpointercapture", clearCanvasMouseActions);
xe.addEventListener("contextmenu", (event) => event.preventDefault());
(document.addEventListener("visibilitychange", () => {
  document.hidden ? Te(!0) : ((T = !0), (ie = performance.now()), u.resume());
}),
  addEventListener("blur", () => u.stopBoost()),
  addEventListener("keydown", (t) => {
    (u.resume(),
      (b[t.code] = !0),
      [
        "Space",
        "ShiftLeft",
        "ShiftRight",
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "KeyF",
      ].includes(t.code) && t.preventDefault(),
      !t.repeat &&
        t.code === "KeyF" &&
        e.started &&
        e.status === "playing" &&
        !e.paused &&
        (dashRequested = true),
      (t.code === "Enter" || t.code === "Space") &&
        e.status === "level-cleared" &&
        nt(),
      (t.code === "KeyP" || t.code === "Escape") && Te());
  }),
  addEventListener("pointerdown", () => (u.prime(), u.resume())),
  addEventListener("keyup", (t) => (b[t.code] = !1)),
  addEventListener("blur", () => {
    for (const t in b) b[t] = !1;
    clearCanvasMouseActions();
    p.boost = !1;
  }));
const p = { x: 0, y: 0, fire: !1, missile: !1, boost: !1 },
  L = document.querySelector("#stick"),
  Je = L.querySelector("i");
function et(t) {
  const a = L.getBoundingClientRect(),
    r = mapJoystickPointer(a, t, Je.getBoundingClientRect());
  ((p.x = r.x),
    (p.y = r.y),
    (Je.style.transform = `translate(${r.translateX}px,${r.translateY}px)`));
}
function tt() {
  ((p.x = p.y = 0), (Je.style.transform = ""));
}
((L.onpointerdown = (t) => {
  (L.setPointerCapture(t.pointerId), et(t));
}),
  (L.onpointermove = (t) => {
    (L.hasPointerCapture?.(t.pointerId) || t.buttons) && et(t);
  }),
  (L.onpointerup = tt),
  (L.onpointercancel = tt),
  (L.onlostpointercapture = tt));
for (const [t, a] of [
  ["touchFire", "fire"],
  ["touchMissile", "missile"],
  ["touchBoost", "boost"],
]) {
  const r = document.querySelector("#" + t),
    i = () => (p[a] = !1);
  ((r.onpointerdown = (l) => {
    (l.preventDefault(), (p[a] = !0), r.setPointerCapture(l.pointerId));
  }),
    (r.onpointerup = i),
    (r.onpointercancel = i),
    (r.onlostpointercapture = i));
}
const gamepadInput = createGamepadInput(() => navigator.getGamepads?.() || []);
let gamepadFrame = gamepadInput.poll();
Object.defineProperty(window, "__moltwingGamepad", {
  configurable: false,
  get() {
    return {
      apiAvailable: typeof navigator.getGamepads === "function",
      secureContext: window.isSecureContext,
      connected: gamepadFrame.connected,
      id: gamepadFrame.id,
      mapping: gamepadFrame.mapping,
      index: gamepadFrame.index,
    };
  },
});
const Ae = {
    dart: [36, 22, 2, 180],
    orb: [34, 34, 4, 260],
    turret: [46, 32, 8, 430],
    mine: [38, 38, 4, 300],
    rammer: [50, 34, 7, 520],
    skimmer: [44, 24, 5, 380],
    elite: [92, 62, 65, 4200],
    interceptor: [38, 20, 2, 260],
    splitter: [44, 30, 4, 390],
    bulwark: [52, 38, 7, 560],
    weaver: [42, 26, 3, 340],
    "rift-manta": [78, 56, 7, 620],
    "arc-lancer": [72, 28, 5, 480],
    "null-sower": [68, 52, 6, 580],
    "warden-anchor": [44, 90, 10, 850],
    "x1x-leech": [54, 30, 3, 520],
    "phase-halo": [58, 58, 6, 680],
    "coil-viper": [70, 34, 5, 640],
    "fork-hunter": [74, 38, 7, 760],
    "orbit-razor": [52, 52, 5, 700],
  },
  Ra = {
    dart: 104,
    orb: 72,
    turret: 104,
    mine: 76,
    rammer: 104,
    skimmer: 110,
    elite: 172,
    interceptor: 108,
    splitter: 116,
    bulwark: 132,
    weaver: 112,
    "rift-manta": 144,
    "arc-lancer": 138,
    "null-sower": 148,
    "warden-anchor": 104,
    "x1x-leech": 126,
    "phase-halo": 120,
    "coil-viper": 148,
    "fork-hunter": 152,
    "orbit-razor": 112,
  };
function f(t, a, r, i = {}) {
  const l = Ae[t],
    baseHp = Ei(t, l[2]),
    difficulty = fa(e.progression?.level || 1);
  const o = enemyHealthForLevel(baseHp, e.progression?.level || 1);
  e.enemies.push(
    M({
      type: t,
      x: a,
      y: r,
      w: l[0],
      h: l[1],
      readableW: Ra[t],
      readableH: enemyRenderSizes[t]?.[1] || l[1],
      hp: o,
      maxHp: o,
      score: l[3],
      age: 0,
      base: r,
      shot: 0.6 + E(),
      charge: 0,
      flash: 0,
      telegraph: 0,
      moveFactor: difficulty.move,
      cooldownFactor: difficulty.cooldown,
      projectileFactor: difficulty.projectile,
      ...i,
    }),
  );
}
function spawnIncomingEnemy(type, authoredX, y, options = {}) {
  f(type, incomingX(authoredX), y, options);
}
function k(t, a, r, i = 58, l = {}) {
  for (let o = 0; o < a; o++) spawnIncomingEnemy(t, 1e3 + o * i, r, l);
}
function Ce(t) {
  for (const a of ft(t))
    spawnIncomingEnemy(a.type, a.x, a.y, { pattern: a.pattern, surface: a.surface });
}
function H(t) {
  const a = [105, 185, 270, 355, 435];
  if (
    (t === "scouts" && k("dart", 5, 170, 52, { pattern: "sine" }),
    t === "chevron" &&
      a.forEach((r, i) =>
        spawnIncomingEnemy("dart", 990 + Math.abs(i - 2) * 58, r, { pattern: "sine" }),
      ),
    t === "weave" &&
      (k("orb", 5, 205, 64, { pattern: "aim" }),
      k("orb", 5, 335, 64, { pattern: "aim", delay: 1 })),
    t === "turretGate" && (Ce(t), k("dart", 4, 270, 55, { pattern: "sine" })),
    (t === "supply" || t === "relief") && spawnIncomingPickup(990, 270, "cache"),
    t === "repair" && spawnIncomingPickup(990, 270, "repair"),
    t === "minefield")
  )
    for (let r = 0; r < 8; r++)
      spawnIncomingEnemy("mine", 990 + r * 88, 95 + (r % 4) * 112, { pattern: "mine" });
  (t === "crossfire" && (Ce(t), k("orb", 4, 270, 60, { pattern: "aim" })),
    t === "ramPair" &&
      (spawnIncomingEnemy("rammer", 1040, 175, { pattern: "ram" }),
      spawnIncomingEnemy("rammer", 1160, 365, { pattern: "ram" })),
    t === "trenchGate" &&
      (k("skimmer", 4, 130, 90, { pattern: "skim" }),
      k("skimmer", 4, 410, 90, { pattern: "skim" })),
    t === "hunterWing" &&
      (k("rammer", 3, 130, 100, { pattern: "ram" }),
      k("orb", 4, 370, 70, { pattern: "aim" })),
    t === "elite" &&
      (spawnIncomingEnemy("elite", 1060, 270, { pattern: "elite" }),
      g("CENTRAL AI ELITE // BREAK THROUGH", 3)),
    t === "pincer" &&
      (k("dart", 5, 120, 62, { pattern: "sine" }),
      k("rammer", 3, 410, 115, { pattern: "ram" })),
    t === "gauntlet" &&
      (k("skimmer", 5, 115, 76, { pattern: "skim" }),
      k("orb", 4, 270, 76, { pattern: "aim" }),
      Ce(t)),
    t === "actSecurity" && g("SECURITY RUN // CENTRAL AI ALERT", 3),
    t === "actBreach" && g("FOLD BREACH // EXIT SIGNAL FOUND", 3),
    t === "preboss" &&
      ((e.ebullets = []),
      spawnIncomingPickup(980, 270, "repair"),
      g("FOLD EXIT // RECOVERY WINDOW", 3)),
    t === "bossWarning" &&
      ((e.enemies = []),
      (e.hazards = []),
      triggerBossWarning("exit-warden", "EXIT WARDEN", 1)),
    t === "boss" && ne());
}
function A(t, a, r = "core", i = {}) {
  const pickup = { x: t, y: a, w: 38, h: 38, type: r, age: 0, ...i };
  pickup.y = clampPickupReachY(pickup.y, pickupReachBounds(), e.player?.h ?? 18, pickup.h, -2);
  e.pickups.push(M(pickup));
}
function spawnIncomingPickup(authoredX, y, type = "core", options = {}) {
  A(incomingX(authoredX), y, type, options);
}
function pickupReachBounds() {
  if (
    e.progression.level > 1 &&
    e.progression.schedule?.choreography !== "level-one-copy"
  )
    return generatedCombatBounds;
  return e.act === 1 ? { top: 68, bottom: 472 } : { top: 0, bottom: G };
}
function advanceX1xDrops() {
  const challenge = e.x1xLevel;
  if (
    !challenge ||
    challenge.settled ||
    e.progression.phase === "clear" ||
    (e.progression.level > 1 && e.progression.phase === "intro")
  )
    return;
  const elapsed = e.progression.level === 1 ? e.time : e.progression.levelTime,
    duration =
      e.progression.level === 1
        ? 75
        : Math.max(24, (e.progression.schedule?.boss?.warningAt || 48) - 10),
    active = e.pickups.reduce(
      (count, pickup) => count + Number(pickup.type === "core" && !pickup.dead),
      0,
    ),
    combatEmitted = releaseX1xDrops(
      challenge,
      Math.max(0, X1X_ACTIVE_CAP - active),
    );
  for (let index = 0; index < combatEmitted; index++) {
    const drop = e.x1xDropQueue.shift() || { x: 1010, y: 270 };
    A(drop.x, drop.y, "core", {
      enemyDrop: !0,
      dropSpeed: 94,
    });
  }
  const room = Math.max(0, X1X_ACTIVE_CAP - active - combatEmitted),
    emitted = x1xDropStep(challenge, elapsed, duration, room),
    first = challenge.ambientSpawned - emitted;
  for (let index = 0; index < emitted; index++) {
    const sequence = first + index,
      plan = ambientX1xPlan(e.progression.level, sequence);
    if (!plan) continue;
    A(1010, plan.y, "core", {
      scheduled: !0,
      authoredFree: !0,
      dropSpeed: 108,
      danger: !1,
    });
  }
}
function Ka(t, a, r) {
  e.hazards.push(M({ x: t, y: a, w: 32, h: 32, a: E() * 6, vx: -r }));
}
function g(t, a = 2, r = "ordinary") {
  const i = Qt(
    { text: e.bannerText, remaining: e.banner, priority: e.bannerPriority },
    t,
    a,
    r,
  );
  ((e.banner = i.remaining),
    (e.bannerText = i.text),
    (e.bannerPriority = i.priority));
}
function R(t) {
  return !t?.audioId || !t.token
    ? !1
    : ((e.announcement = t),
      t.played || (u.announce(t.audioId), (t.played = !0)),
      !0);
}
function triggerBossWarning(id, name, level) {
  (R($(id, name, level)),
    u.sfx("warning"),
    u.announceText("WARNING! INCOMING BOSS!"));
}
function ne() {
  const hp=bossHealth("exit-warden",1);
  ((e.boss = {
    x: 1120,
    y: 270,
    w: 170,
    h: 230,
    hp,
    maxHp: hp,
    phase: 1,
    age: 0,
    shot: 1.5,
    charge: 0,
    telegraph: 0,
    flash: 0,
    weakFlash: 0,
    weakHits: 0,
    arms: 2,
  }),
    u.setSection("boss"));
}
function Me() {
  const t = e.progression.schedule.boss.id,
    a = ye[t],
    r = bossHealth(t,e.progression.level);
  ((e.boss = {
    id: t,
    name: a.name,
    x: 1120,
    y: 270,
    w: a.hitbox?.[0] || 170,
    h: a.hitbox?.[1] || 230,
    hp: r,
    maxHp: r,
    phase: 1,
    age: 0,
    shot: 1.5,
    charge: 0,
    telegraph: 0,
    flash: 0,
    weakFlash: 0,
    weakHits: 0,
    arms: 2,
    emitter: [...a.emitter],
    renderWidth: a.renderWidth || 300,
    attackEpoch: 0,
  }),
    (e.progression.phase = "boss"),
    u.setSection("boss"));
}
const SCENE_CATCHUP = 2.5;
const WAVE_READY_LINES = 20;
const PICKUP_REACH_CORRECTION = 190;
const enemyCallouts = {
  "rift-manta": ["RIFT MANTA", "BROAD SWEEP"],
  "arc-lancer": ["ARC LANCER", "LANE BREACH"],
  "null-sower": ["NULL SOWER", "SEED BURST"],
  "warden-anchor": ["WARDEN ANCHOR", "PROTECTION TETHER"],
  "x1x-leech": ["X1X LEECH", "RECOVER X1X"],
  "phase-halo": ["PHASE HALO", "MIRRORED WARP"],
  "coil-viper": ["COIL VIPER", "OSCILLATING PULSE"],
  "fork-hunter": ["FORK HUNTER", "BRACED RAIL"],
  "orbit-razor": ["ORBIT RAZOR", "CURVED BLADE"],
};
function startObjective(definition) {
  e.objective = definition
    ? { ...definition, progress: 0, remaining: definition.duration, status: "active" }
    : null;
}
function progressObjective(type) {
  const objective = e.objective;
  if (!objective || objective.status !== "active" || objective.target !== type) return !1;
  objective.progress++;
  if (objective.progress < objective.goal) return !1;
  ((objective.status = "complete"),
    (e.score += 1500),
    g("OBJECTIVE COMPLETE · +1,500", 2, "upgrade"),
    u.sfx("upgrade"));
  return !0;
}
function advanceObjective(dt) {
  const objective = e.objective;
  if (!objective || objective.status !== "active") return;
  objective.remaining = Math.max(0, objective.remaining - Math.max(0, dt));
  if (objective.remaining === 0) objective.status = "missed";
}
function rt(t, phase = 0, directedEntries = null) {
  if (!t || !Number.isInteger(t.index) || t.index < 1 || t.index > e.progression.schedule.waves.length) return !1;
  const a = e.progression.schedule.difficulty,
    phaseEntries = directedEntries || t.entries.filter((entry) => (entry.phase ?? 0) === phase);
  if (!phaseEntries.length) return !1;
  for (const r of phaseEntries)
    e.enemies.length < 12 &&
      spawnIncomingEnemy(
        r.type,
        1e3 + r.entryOffset * 72,
        clampEnemyVisual(
          r.y,
          Ae[r.type][1],
          enemyRenderSizes[r.type]?.[1] || Ae[r.type][1],
          generatedCombatBounds.top,
          generatedCombatBounds.bottom,
        ),
        {
        pattern: r.pattern,
        behavior: r.behavior,
        threatCost: r.threatCost,
        attackStyle: r.attackStyle,
        role: r.role,
        anchorEdge: r.anchorEdge,
        launchEdge: r.launchEdge || null,
        entryOffset: r.entryOffset,
        wingId: r.wingId,
        wingSlot: r.wingSlot,
        enemyId: `${r.wingId}:${r.wingSlot}`,
        wingOffsetX: r.wingOffsetX,
        wingOffsetY: r.wingOffsetY,
        formationSlotY: r.formationSlotY,
        formationBeat: t,
        formationStartedAt: t.at + phase * 5.8,
        formationOwned: r.formationOwned,
        formationBreakAt: r.formationBreakAt,
        soloPattern: r.soloPattern,
        soloAttackStyle: r.soloAttackStyle,
        formationAttackAt: Number((r.at + r.attackDelay).toFixed(3)),
        formationReleaseConsumed: false,
        reentryPasses: r.reentryPasses,
        reentries: 0,
        surface: r.anchorEdge,
        encounterPhase: phase,
        shot: r.attackDelay,
        hp:
          Ei(r.type, Ae[r.type][2]) +
          Math.min(
            r.type === "bulwark" ? a.hpBonus : Math.ceil(a.hpBonus / 2),
            4,
          ),
        maxHp:
          Ei(r.type, Ae[r.type][2]) +
          Math.min(
            r.type === "bulwark" ? a.hpBonus : Math.ceil(a.hpBonus / 2),
            4,
          ),
        moveFactor: a.move,
        cooldownFactor: a.cooldown,
        projectileFactor: a.projectile,
      });
  if (phase === 0 && phaseEntries.some((entry) => entry.wingSlot === 0)) {
    t.item && A(1040, t.safeLane, t.item);
    startObjective(t.objective);
    const introduced = phaseEntries.find(
      (entry) => enemyCallouts[entry.type] && !e.encounteredTypes.includes(entry.type),
    );
    if (introduced) {
      e.encounteredTypes.push(introduced.type);
      const [name, role] = enemyCallouts[introduced.type];
      g(`${name} // ${role}`, 2.8, "critical");
    } else if (t.objective) g(`OBJECTIVE // ${t.objective.text}`, 2.1, "ordinary");
  }
  return !0;
}
function Na(t) {
  const a = e.progression;
  if (((a.levelTime += t), a.phase === "intro")) {
    ((a.introRemaining -= t),
      a.introRemaining <= 0 &&
        ((a.phase = "combat"),
        a.schedule.choreography === "level-one-copy" && (a.levelTime = 0),
        g(
          `WAVE ${a.level} // ${a.schedule.theme.replaceAll("-", " ").toUpperCase()}`,
          2.5,
          "critical",
        )));
    return;
  }
  if (a.schedule.choreography === "level-one-copy") {
    if (a.phase === "combat") {
      a.copiedTimeline ||= createCopiedTimeline(a.schedule);
      const copiedDifficulty = fa(a.level),
        handoffClock = campaignHandoffClock({
          level: a.level,
          levelTime: a.levelTime,
          timeline: a.copiedTimeline,
          enemies: e.enemies,
          exhaustedAt: a.schedule.prebossAt,
        });
      if (handoffClock > a.levelTime) a.levelTime = handoffClock;
      a.sceneTime = Math.min(a.levelTime, (a.sceneTime || 0) + t * SCENE_CATCHUP);
      const events = advanceCopiedTimeline(a.copiedTimeline, a.levelTime);
      for (const event of events) {
        if (event.sideEvent) {
          H(event.id);
          continue;
        }
        for (const entry of event.entries) {
          const baseHp = Ei(entry.baseType, Ae[entry.baseType][2]),
            copiedHp = enemyHealthForLevel(baseHp, a.level, entry.healthPhase);
          f(entry.baseType, campaignEntryX(entry.x), entry.y, {
            pattern: entry.pattern,
            attackOffset: entry.attackOffset,
            enemyId: entry.enemyId,
            copiedBaseType: entry.baseType,
            visualType: entry.type,
            surface: entry.surface,
            delay: entry.delay,
            copiedLevelOne: true,
            hp: copiedHp,
            maxHp: copiedHp,
            cooldownFactor: copiedDifficulty.cooldown,
            projectileFactor: copiedDifficulty.projectile,
            w: Ae[entry.baseType][0],
            h: Ae[entry.baseType][1],
            readableW: Ra[entry.baseType],
            readableH: enemyRenderSizes[entry.baseType]?.[1] || Ae[entry.baseType][1],
            moveFactor: copiedDifficulty.move,
          });
        }
      }
      a.pressureStream ||= { clock: 0, sequence: 0 };
      for (const rush of advancePressureStream(
        a.pressureStream,
        t,
        a.level,
        e.enemies.length,
      )) {
        const streamHp = enemyHealthForLevel(Ei(rush.type, Ae[rush.type][2]), a.level);
        f(rush.type, incomingX(rush.x), rush.y, {
          pattern: rush.pattern,
          copiedBaseType: rush.type,
          copiedLevelOne: true,
          pressureStream: true,
          hp: streamHp,
          maxHp: streamHp,
          cooldownFactor: copiedDifficulty.cooldown,
          projectileFactor: copiedDifficulty.projectile,
          moveFactor: copiedDifficulty.move,
        });
      }
      let releasedEventCount = 0;
      for (const event of a.schedule.events)
        if (event.at <= a.levelTime) releasedEventCount += 1;
      a.wave = releasedEventCount;
      if (!a.prebossCleaned && a.levelTime >= a.schedule.prebossAt) {
        a.prebossCleaned = true;
        e.ebullets = [];
        spawnIncomingPickup(980, 270, "repair");
        g("FOLD EXIT // RECOVERY WINDOW", 3);
      }
      if (a.levelTime >= a.schedule.boss.warningAt) {
        a.phase = "boss-warning";
        e.enemies = [];
        e.hazards = [];
        const bossId = a.schedule.boss.id;
        triggerBossWarning(bossId, ye[bossId].name, a.level);
      }
    } else if (a.phase === "boss-warning" && a.levelTime >= a.schedule.boss.bossAt) Me();
    if (a.phase !== "combat")
      a.sceneTime = Math.min(a.levelTime, (a.sceneTime || 0) + t * SCENE_CATCHUP);
    return;
  }
  if (a.breatherRemaining > 0) {
    a.breatherRemaining = Math.max(0, a.breatherRemaining - t);
    return;
  }
  const r = a.schedule.breathers?.[a.breathersUsed];
  if (
    r &&
    a.wave === r.afterWave &&
    e.enemies.length === 0 &&
    e.ebullets.length === 0 &&
    !e.announcement.remaining
  ) {
    ((a.breatherRemaining = r.duration),
      a.breathersUsed++,
      g("SIGNAL CLEAR // ADVANCE", Math.min(1.4, r.duration), "ordinary"));
    return;
  }
  if (a.phase === "combat" && a.wave < a.schedule.waves.length) {
    if (a.schedule.formationGrammar) {
      a.formationDirector ||= createFormationDirector(a.schedule);
      const activeThreat = e.enemies.reduce(
        (sum, enemy) => sum + Math.max(1, Number(enemy.threatCost) || 1),
        0,
      );
      const releases = advanceFormationDirector(a.formationDirector, a.levelTime, {
        active: e.enemies.length,
        activeThreat,
      });
      for (const release of releases) rt(release.beat, release.phase, [release]);
      a.wave = a.schedule.waves.filter((beat) =>
        beat.entries.every((entry) => entry.at <= a.formationDirector.lastTime),
      ).length;
      if (a.formationDirector.done) a.wave = a.schedule.waves.length;
    } else {
    const i = a.schedule.waves[a.wave],
      phase = a.encounterPhase ?? 0,
      elapsed = a.levelTime - a.waveStartedAt,
      allVisible = e.enemies.every((enemy) => Be(enemy)),
      ready = encounterReady(i, phase, {
        active: e.enemies.length,
        activeThreat: e.enemies.reduce(
          (sum, enemy) => sum + Math.max(1, Number(enemy.threatCost) || 1),
          0,
        ),
        hostileProjectiles: e.ebullets.length,
        allVisible,
        elapsed,
      });
    if (ready && rt(i, phase)) {
      phase === 0 && (a.waveStartedAt = a.levelTime);
      a.encounterPhase = phase + 1;
      if (a.encounterPhase >= i.phaseCount) {
        a.wave++;
        a.encounterPhase = 0;
        a.waveStartedAt = a.levelTime;
      }
    }
    }
  }
  if (
    a.phase === "combat" &&
    a.wave === a.schedule.waves.length &&
    e.enemies.length === 0 &&
    a.levelTime >= a.schedule.boss.warningAt
  ) {
    a.phase = "boss-warning";
    const i = a.schedule.boss.id;
    (R($(i, ye[i].name, a.level)), u.sfx("warning"), Me());
  }
}
let nextLevelLoading = false;
async function nt() {
  if (e.status !== "level-cleared" || nextLevelLoading) return;
  const nextButton = document.querySelector("#next-level");
  nextLevelLoading = true;
  nextButton.disabled = true;
  nextButton.textContent = "LOADING NEXT WAVE…";
  try {
    await hydrateDeferredCampaign();
  } catch (error) {
    console.error(error);
    document.querySelector("#asset-error").textContent =
      `NEXT WAVE LOAD ERROR // ${error.message}`;
    nextButton.disabled = false;
    nextButton.textContent = "TRY NEXT WAVE AGAIN";
    nextLevelLoading = false;
    return;
  }
  nextButton.textContent = "NEXT LEVEL";
  nextButton.disabled = false;
  u.setSection("level2");
  const t = {
    enemies: e.enemies,
    pbullets: e.pbullets,
    ebullets: e.ebullets,
    hazards: e.hazards,
    pickups: e.pickups,
    particles: e.particles,
    movementTrails: e.movementTrails,
  };
  ha(e.progression, e.player, t) &&
    ((e.progression.schedule = buildLevelOneChoreographySchedule(e.progression.level)),
    (e.progression.copiedTimeline = null),
    (e.progression.pressureStream = null),
    (e.progression.sceneTime = 0),
    (e.progression.prebossCleaned = false),
    (e.progression.bossWarningIssued = false),
    (e.movementTrails.length = 0),
    (e.scoreBursts.length = 0),
    (e.player.trailClock = 0),
    (e.player.boosting = !1),
    (e.status = "playing"),
    (e.time = 0),
    (e.worldDistance = 0),
    (e.levelEnemiesDestroyed = 0),
    (e.missileAmmoDropsThisLevel = 0),
    (e.eventIndex = C.length),
    (e.chain = $e(e.chain)),
    (e.announcement = ve()),
    (e.boss = null),
    (e.x1xStreak = { count: 0, remaining: 0, best: 0 }),
    (e.x1xLevel = createX1xChallenge(e.score)),
    (e.x1xDropQueue = []),
    (e.x1xBonus = null),
    (e.x1xAllAnnounced = !1),
    resetDashForLevelInPlace(e.dash, e.progression.level),
    resetAimFromPlayerInPlace(e.aim, e.player, { left: 0, right: B, top: 0, bottom: G }),
    (E = ce(e.progression.levelSeed)),
    (e.zone = e.progression.schedule.theme.replaceAll("-", " ").toUpperCase()),
    document.querySelector("#end").classList.add("hidden"),
    document.querySelector("#next-level").classList.add("hidden"),
    e.progression.extraLifeAwarded
      ? (g(`WAVE ${e.progression.level} · EXTRA LIFE · ${e.player.lives} SHIPS`, 3, "upgrade"), u.sfx("upgrade"))
      : g(`WAVE ${e.progression.level}`, 2.6, "critical"),
    beginCanonicalWaveReady(e.progression.level),
    (T = !0));
  nextLevelLoading = false;
}
function I(t, a, r = "#ffc85a", i = 12, l = 1) {
  for (let o = 0; o < i && P(e.particles.length, Se); o++) {
    const m = E() * Math.PI * 2,
      c = (35 + E() * 150) * l;
    e.particles.push({
      x: t,
      y: a,
      vx: Math.cos(m) * c,
      vy: Math.sin(m) * c,
      life: 0.25 + E() * 0.65,
      s: 1 + E() * 4,
      color: r,
      kind: o % 3 ? "spark" : "debris",
    });
  }
}
function D(t) {
  if (!P(e.ebullets.length, Ca)) return;
  const projectile = stampEnemyProjectile(
    t,
    e.enemyProjectileSerial,
    e.progression.level === 1 ? e.time : e.progression.levelTime,
  );
  e.enemyProjectileSerial = projectile.projectileId;
  e.ebullets.push(projectile);
}
function Le(t, a = 0) {
  const r = e.player,
    i = vt(t),
    l = t.type === "interceptor" ? Sa(t, r, 200) : r,
    o = 175 * (t.projectileFactor || 1),
    m = Math.atan2(l.y - i.y, l.x - i.x) + a,
    c = t.type === "rift-manta" || t.type === "weaver";
  D({
    ...i,
    vx: Math.cos(m) * o,
    vy: Math.sin(m) * o,
    r: 5,
    color: c ? "#66f7e8" : "#ff557f",
    electric: c,
    ownerEnemyId: t.enemyId,
    wingId: t.wingId,
    createdAt: e.progression.levelTime,
  });
}
function deployNullSeed(t) {
  const origin = vt(t),
    factor = t.projectileFactor || 1;
  D({
    ...origin,
    vx: -118 * factor,
    vy: 0,
    r: 8,
    color: "#ffbf57",
    kind: "void-seed",
    fuse: 0.88,
    projectileFactor: factor,
    ownerEnemyId: t.enemyId,
    wingId: t.wingId,
    createdAt: e.progression.levelTime,
  });
}
function fireFormationProjectile(t, { angle = 0, speed = 220, radius = 5, color = "#ff557f", kind = "bolt" }) {
  const origin = vt(t),
    aim = Math.atan2(e.player.y - origin.y, e.player.x - origin.x) + angle,
    factor = t.projectileFactor || 1;
  D(inheritFormationProjectileOwner({
    ...origin,
    vx: Math.cos(aim) * speed * factor,
    vy: Math.sin(aim) * speed * factor,
    r: radius,
    color,
    kind,
  }, t, e.progression.levelTime));
}
function releaseFormationAttack(t) {
  const pattern = t.soloPattern,
    payload = formationSpecialistPayload(t.type);
  if (payload === "void-seed") deployNullSeed(t);
  else if (payload === "halo-pair") {
    Le(t, -0.14);
    Le(t, 0.14);
  } else if (payload === "coil-pulse") {
    const origin = vt(t);
    D(inheritFormationProjectileOwner({
      ...origin,
      vx: -190 * (t.projectileFactor || 1),
      vy: 0,
      r: 8,
      color: "#66f7e8",
      kind: "coil-pulse",
      originY: origin.y,
      waveAmp: 42,
      waveFreq: 7,
      age: 0,
    }, t, e.progression.levelTime));
  } else if (payload === "fork-slug")
    D(inheritFormationProjectileOwner({
      ...makeForkSlug(t, t.projectileFactor),
      ...vt(t),
    }, t, e.progression.levelTime));
  else if (payload === "orbit-blade")
    D(inheritFormationProjectileOwner({
      ...makeOrbitBlade(t, t.projectileFactor),
      ...vt(t),
    }, t, e.progression.levelTime));
  else if (payload === "rift-pair") {
    Le(t);
    t.pendingShots = 1;
    t.pendingShotDelay = 0.11;
  } else if (payload === "lance-slug")
    fireFormationProjectile(t, { speed: 360, radius: 7, color: "#66f7e8", kind: "lance-slug" });
  else if (payload === "guard-burst") {
    fireFormationProjectile(t, { angle: -0.1, speed: 185, radius: 6, color: "#ffbf57", kind: "guard-bolt" });
    fireFormationProjectile(t, { angle: 0.1, speed: 185, radius: 6, color: "#ffbf57", kind: "guard-bolt" });
  } else if (payload === "splitter-burst") {
    fireFormationProjectile(t, { angle: -0.2, speed: 235, kind: "splitter-bolt" });
    fireFormationProjectile(t, { angle: 0.2, speed: 235, kind: "splitter-bolt" });
  } else if (payload === "warden-pulse")
    fireFormationProjectile(t, { speed: 175, radius: 7, color: "#66f7e8", kind: "warden-pulse" });
  else if (payload === "leech-pulse")
    fireFormationProjectile(t, { speed: 210, radius: 6, color: "#bc7cff", kind: "leech-pulse" });
  else if (pattern === "weaver") {
    Le(t, -0.11);
    Le(t, 0.11);
  } else if (pattern === "elite") {
    Le(t, -0.25);
    Le(t);
    Le(t, 0.25);
  } else Le(t);
  t.formationReleaseConsumed = true;
  t.formationReleaseCount = (t.formationReleaseCount || 0) + 1;
  t.lastFormationReleaseAt = e.progression.levelTime;
  const releaseState = e.progression.formationDirector?.releaseStates?.get(t.wingId);
  if (releaseState) {
    releaseState.cursor++;
    releaseState.lastAt = e.progression.levelTime;
  }
}
function formationReleaseReady(t, readable) {
  const director = e.progression.formationDirector,
    plan = t.formationBeat?.attackPlan?.phases?.[t.encounterPhase];
  if (!director?.releaseStates || !plan || !readable || t.formationReleaseConsumed) return false;
  let state = director.releaseStates.get(t.wingId);
  if (!state) {
    state = { cursor: 0, lastAt: Number.NEGATIVE_INFINITY };
    director.releaseStates.set(t.wingId, state);
  }
  while (state.cursor < plan.slots.length) {
    const expected = plan.slots[state.cursor],
      member = e.enemies.find((enemy) =>
        enemy.hp > 0 && enemy.wingId === t.wingId && enemy.wingSlot === expected &&
        !enemy.formationReleaseConsumed,
      );
    if (member) break;
    state.cursor++;
  }
  if (state.cursor >= plan.slots.length || plan.slots[state.cursor] !== t.wingSlot) return false;
  const eligibleAt = formationReleaseEligibleAt(t.formationStartedAt, plan, state);
  return e.progression.levelTime >= eligibleAt;
}
function se(t) {
  return Ue({
    time: e.time,
    verticalIntentTime: t.verticalIntentTime,
    vy: t.vy,
  });
}
function st(t) {
  const a = Ve(t, se(t), "pulse"),
    spreadBoost = t.weaponBoost === "spread" && t.weaponBoostTime > 0,
    laserBoost = t.weaponBoost === "laser" && t.weaponBoostTime > 0,
    r = spreadBoost
      ? [-0.22, -0.11, 0, 0.11, 0.22]
      : t.upgrades.includes("spread")
        ? [-0.13, 0, 0.13]
        : [0],
    i = t.overdrive > 0;
  let launched = false;
  for (const l of r)
    if (P(e.pbullets.length, Ze)) {
      e.pbullets.push({
        x: a.x,
        y: a.y,
        vx: 720 * Math.cos(l),
        vy: 720 * Math.sin(l),
        w: t.upgrades.includes("laser") ? 23 : 14,
        h: t.upgrades.includes("laser") ? 5 : 4,
        damage: shotDamage(l, t.upgrades.includes("laser"), i, laserBoost),
        pierce: t.upgrades.includes("laser") ? 2 + (laserBoost ? 1 : 0) : 0,
        kind: t.upgrades.includes("laser") ? "laser" : "pulse",
      });
      launched = true;
    }
  if (!launched) return false;
  registerGunShot(t);
  ((t.shot = (t.upgrades.includes("laser") ? 0.1 : 0.12) * (i ? 0.78 : 1)),
    (e.muzzle = 0.045),
    u.sfx(t.upgrades.includes("laser") ? "laser" : "shot"));
  return true;
}
function it(t) {
  if (!t.upgrades.includes("missile")) {
    (zt(e.seekerWarningAt, e.time, !1) &&
      ((e.seekerWarningAt = e.time), g("MISSILES LOCKED · COLLECT MISSILE DROPS", 1.6)),
      (t.missile = 0.12));
    return;
  }
  const available = Math.max(0, Math.floor(Number(t.missileAmmo) || 0));
  if (available <= 0) {
    (zt(e.seekerWarningAt, e.time, !1) &&
      ((e.seekerWarningAt = e.time), g("MISSILES EMPTY · COLLECT AMMO", 1.6)),
      (t.missile = 0.12));
    return;
  }
  const a = Ve(t, se(t), "missile");
  const boosted = t.weaponBoost === "missile" && t.weaponBoostTime > 0,
    offsets = boosted ? [-16, -6, 6, 16] : [-7, 7];
  let launched = false,
    launchedCount = 0;
  for (const r of offsets.slice(0, available)) {
    if (!P(e.pbullets.length, Ze)) continue;
    e.pbullets.push({
      x: a.x,
      y: a.y + r,
      vx: 330,
      vy: r * 4,
      w: 20,
      h: 8,
      damage: 7,
      pierce: 0,
      kind: "missile",
    });
    launched = true;
    launchedCount++;
  }
  launched && (consumeMissileAmmo(t, launchedCount), (t.missileTutorialDone = true));
  if (launched) ((t.missile = boosted ? 0.48 : 0.85), u.sfx("missile"));
}
function dashCombatBounds(player) {
  const top =
      e.progression.level > 1 && e.progression.schedule?.choreography !== "level-one-copy"
        ? generatedCombatBounds.top
        : e.act === 1
          ? 68
          : 0,
    bottom =
      e.progression.level > 1 && e.progression.schedule?.choreography !== "level-one-copy"
        ? generatedCombatBounds.bottom
        : e.act === 1
          ? 472
          : G;
  return {
    left: player.w / 2,
    right: B - player.w / 2,
    top: top + player.h / 2,
    bottom: bottom - player.h / 2,
  };
}
function emitDashTrail(start, end) {
  const count = e.reducedMotion ? 12 : 32;
  for (let index = 0; index < count && e.movementTrails.length < 72; index++) {
    const progress = count === 1 ? 0 : index / (count - 1),
      x = start.x + (end.x - start.x) * progress,
      y = start.y + (end.y - start.y) * progress,
      life = 0.4 + E() * 0.22;
    e.movementTrails.push({
      x,
      y,
      px: x,
      py: y,
      vx: 0,
      vy: 0,
      life,
      maxLife: life,
      s: 9 + E() * 5,
      diffuse: 34,
      color: index % 3 === 0 ? "#fff39a" : "#ffe45b",
      kind: "dash-diffuse",
    });
    if (index % 2 !== 0 || e.movementTrails.length >= 72) continue;
    e.movementTrails.push({
      x,
      y,
      px: x,
      py: y,
      vx: 0,
      vy: 0,
      life: life * 0.7,
      maxLife: life * 0.7,
      s: 3 + E() * 3,
      diffuse: 0,
      color: index % 3 === 0 ? "#fff39a" : "#ffe45b",
      kind: "dash-electric",
    });
  }
}
function emitDashImpact(target, start, end, count = 8) {
  for (const part of createDashImpactParts(target, start, end, E, count)) {
    if (!P(e.particles.length, Se)) break;
    e.particles.push(part);
  }
  I(target.x, target.y, "#fff39a", count + 5, 1.35);
}
function performDash() {
  if (!e.player || e.status !== "playing" || e.paused) return false;
  if (e.dash.charge !== 1) {
    g("DASH EMPTY · COLLECT ⚡", 1.1, "critical");
    return false;
  }
  const active = beginDashInPlace(e.dash, e.player, e.aim, dashCombatBounds(e.player));
  if (!active) return false;
  e.player.vx = 0;
  e.player.vy = 0;
  let dashImpacted = false;
  for (const enemy of collectDashPathHits(active.start, active.end, e.enemies)) {
    if (enemy.protectedBy) continue;
    enemy.hp = 0;
    emitDashImpact(enemy, active.start, active.end, 8);
    Ba(enemy, "dash");
    dashImpacted = true;
  }
  if (e.boss && !e.boss.defeated && dashPathHitsEntity(active.start, active.end, e.boss, 16)) {
    const hpBefore = e.boss.hp,
      phaseBefore = yt(hpBefore, e.boss.maxHp),
      result = Mt(e.boss, dashBossDamage(e.boss)),
      phaseAfter = yt(e.boss.hp, e.boss.maxHp);
    if (result.hit) {
      dashImpacted = true;
      emitDashImpact(e.boss, active.start, active.end, 11);
      e.score += bossScore(hpBefore - e.boss.hp, phaseBefore, phaseAfter);
      if (phaseAfter > phaseBefore) {
        g("BOSS PHASE BREAK · +1,500", 2, "critical");
        e.chainPulse = Math.max(e.chainPulse, 0.75);
      }
      e.boss.flash = 0.1;
      e.freeze = Math.max(e.freeze, 0.012);
      e.shake = Math.max(e.shake, 2.2);
      I(e.boss.x, e.boss.y, "#ffe45b", 12, 0.9);
      if (result.defeated) ot();
    }
  }
  emitDashTrail(active.start, active.end);
  I(active.start.x, active.start.y, "#ffe45b", 14, 1.1);
  I(active.end.x, active.end.y, "#fff39a", 18, 1.2);
  g("ELECTRIC DASH", 1, "upgrade");
  if (dashImpacted) {
    e.freeze = Math.max(e.freeze, 0.035);
    e.shake = Math.max(e.shake, 3.8);
    u.playImpact("dash-impact");
  } else u.playImpact("impact-electric");
  T = true;
  return true;
}
function Pa(t) {
  if (!e.started || e.paused) return;
  if ((oa(e), e.terminal)) return qa(t);
  if (e.status !== "playing") return;
  const a = e;
  if (a.waveReady && !a.waveReady.complete) {
    Ia(a.announcement, t);
    if (a.progression.level > 1 && a.progression.phase === "intro") Na(t);
    if (advanceCanonicalWaveReady(a.waveReady, t)) {
      a.waveReady = null;
      a.announcement = ve();
      g("GO!", 0.8, "critical");
    }
    return;
  }
  if (e.freeze > 0) {
    e.freeze -= t;
    return;
  }
  t *= Ni;
  const r = a.player,
    i = a.time,
    readyBefore = a.readyPulse;
  ((a.time += t),
    Ia(a.announcement, t),
    a.progression.level === 1
      ? ((a.act = Wt(a.time)), (a.zone = S[a.act]))
      : (Na(t),
        (a.act =
          a.progression.schedule?.choreography === "level-one-copy"
            ? Wt(a.progression.levelTime)
            : 2)),
    (a.worldDistance = Ht(a.worldDistance, t, a.boss ? 34 : y)),
    (a.scroll = a.worldDistance),
    advanceX1xDrops());
  const l = Zt(
    { text: a.bannerText, remaining: a.banner, priority: a.bannerPriority },
    t,
  );
  if (
    ((a.banner = l.remaining),
    (a.bannerText = l.text),
    (a.bannerPriority = l.priority),
    jt(a.chain, t),
    ya(r, t),
    (a.tutorial = Math.max(0, a.tutorial - t)),
    (a.muzzle = Math.max(0, a.muzzle - t)),
    (a.shake = Math.max(0, a.shake - t * 14)),
    (a.flash = Math.max(0, a.flash - t)),
    (a.hullFlash = Math.max(0, a.hullFlash - t)),
    (a.readyPulse = Math.max(0, a.readyPulse - t)),
    (a.chainPulse = Math.max(0, a.chainPulse - t)),
    (r.inv = Math.max(0, r.inv - t)),
    (r.shot -= t),
    (r.missile -= t),
    (r.recoil = 0),
    weaponBoostStep(r, t),
    x1xStep(a.x1xStreak, t),
    advanceObjective(t),
    a.progression.level === 1)
  )
    for (; a.eventIndex < C.length && C[a.eventIndex].time <= a.time; )
      (C[a.eventIndex].time > i && H(C[a.eventIndex].id), a.eventIndex++);
  const followup = respawnFollowup(r, a.respawnTeachingPending, readyBefore, a.readyPulse);
  a.respawnTeachingPending = followup.pending;
  if (followup.text) g(followup.text, 3, "upgrade");
  advanceAimFromStickInPlace(
    a.aim,
    { x: gamepadFrame.aimX, y: gamepadFrame.aimY },
    t,
    { left: 0, right: B, top: 0, bottom: G },
  );
  if (dashRequested) {
    dashRequested = false;
    performDash();
  }
  const input = combineGameInput(
      {
        x: (b.ArrowRight || b.KeyD ? 1 : 0) - (b.ArrowLeft || b.KeyA ? 1 : 0) + p.x,
        y: (b.ArrowDown || b.KeyS ? 1 : 0) - (b.ArrowUp || b.KeyW ? 1 : 0) + p.y,
        fire: de(b, p, "fire"),
        missile: de(b, p, "missile"),
        boost: de(b, p, "boost"),
      },
      gamepadFrame,
    ),
    o = input.x,
    m = input.y,
    h = Math.hypot(o, m) > 0.08,
    v = input.boost,
    z = la(r, v, h || v);
  (_t(r, t, v, h || v),
    z && r.boosting ? u.startBoost() : r.boosting || u.stopBoost(),
    (r.boostKick = Math.max(0, r.boostKick - t)));
  const De = dt;
  ((r.verticalIntentTime = m ? r.verticalIntentTime + t : 0),
    (r.vx = We(r.vx, Pi(o, m, r.boosting, De, "x"), t, o || r.boosting ? 22 : 16)),
    (r.vy = We(r.vy, Pi(o, m, r.boosting, De, "y"), t, m ? 22 : 16)),
    (r.x += r.vx * t),
    (r.y += r.vy * t));
  const oe = Ue({
      time: a.time,
      verticalIntentTime: r.verticalIntentTime,
      vy: r.vy,
    }),
    ct = He(oe);
  if (
    (Object.assign(
      r,
      _e(r.x, r.y, ct, {
        left: 0,
        right: B,
        top:
          a.progression.level > 1 &&
          a.progression.schedule?.choreography !== "level-one-copy"
            ? generatedCombatBounds.top
            : a.act === 1
              ? 68
              : 0,
        bottom:
          a.progression.level > 1 &&
          a.progression.schedule?.choreography !== "level-one-copy"
            ? generatedCombatBounds.bottom
            : a.act === 1
              ? 472
              : G,
      }),
    ),
    z)
  ) {
    const n = me(oe, r);
    fi(a.movementTrails, n, r, E, 72, 12);
  }
  advanceDashInPlace(a.dash, r, t);
  if (a.dash.active) {
    r.vx = 0;
    r.vy = 0;
  }
  const ut = Math.hypot(r.vx, r.vy) > 24,
    Oe = $t(r, t, r.boosting, ut, a.reducedMotion);
  const fireHeld = input.fire;
  coolGunHeat(r, t, fireHeld);
  (Oe && he(a.movementTrails, Oe, me(oe, r), r, r.boosting, E, 72),
    Yt(a.movementTrails, t),
    fireHeld && gunReady(r) && r.shot <= 0 && st(r),
    input.missile && r.missile <= 0 && it(r),
    a.hazards.forEach((n) => {
      ((n.x += n.vx * t), (n.a += t * 2));
    }),
    q(a.hazards, (n) => n.x > -50));
  for (const enemy of a.enemies) enemy.protectedBy = null;
  for (const anchor of a.enemies)
    if (anchor.type === "warden-anchor" && !anchor.copiedLevelOne && anchor.hp > 0) {
      anchor.anchorTarget = anchorTarget(anchor, a.enemies);
      if (anchor.anchorTarget) anchor.anchorTarget.protectedBy = anchor;
    }
  for (const n of a.enemies) {
    resetEnemyBody(n);
    ((n.age += t), (n.flash = Math.max(0, n.flash - t)));
    if (
      n.formationOwned &&
      !n.formationDetached &&
      n.age >= n.formationBreakAt &&
      n.soloPattern
    ) {
      n.pattern = n.soloPattern;
      n.attackStyle = n.soloAttackStyle;
      n.shot = Math.max(0.45, Number(n.shot) || 0);
      n.formationDetached = true;
    }
    n.type === "bulwark" && !n.copiedLevelOne && advanceBulwarkGuard(n, t);
    if (n.launchEdge)
      n.base = surfaceLane(n.launchEdge, n.age, r.y, generatedCombatBounds, n.readableH);
    const w = Be(n);
    ra(n, t, P(a.particles.length, Se)) &&
      I(
        n.x + ((n.age * 37) % 9) - 4,
        n.y + ((n.age * 23) % 7) - 3,
        "#66f7e8",
        1,
        0.12,
      );
    let d = -125;
    const motionScale = n.movementScale || 1,
      motionTempo = n.movementTempo || 1;
    if (
      (n.pattern === "sine" &&
        ((n.y = n.base + Math.sin(n.age * 2.5 * motionTempo) * 48 * motionScale), (d = -170)),
      n.pattern === "aim" &&
        ((n.y = n.base + Math.sin(n.age * 1.7 * motionTempo) * 25 * motionScale), (d = -105)),
      n.pattern === "sentinel" &&
        ((n.y = n.base + Math.sin(n.age * 2 * motionTempo) * 12), (d = -78)),
      n.pattern === "turret" && (d = -72),
      n.pattern === "mine" &&
        ((d = -92), (n.y = n.base + Math.sin(n.age * motionTempo) * 28 * motionScale)),
      n.pattern === "ram" &&
        ((d = n.age < 1.2 ? -72 : -285),
        (n.y += (r.y - n.y) * t * (n.age < 1.2 ? 1.3 : 0.12))),
      n.pattern === "skim" &&
        ((d = -205), (n.y = n.base + Math.sin(n.age * 4 * motionTempo) * 16 * motionScale)),
      n.pattern === "elite" &&
        ((d = -58), (n.y = 270 + Math.sin(n.age * 1.2 * motionTempo) * 150)),
      n.behavior === "sine-scout" &&
        ((d = -150 * n.moveFactor),
        (n.y = n.base + Math.sin(n.age * 2.25) * 34)),
      n.behavior === "measured-aim" &&
        ((d = -98 * n.moveFactor),
        (n.y += gt(e.player.y - n.y, -42, 42) * Math.min(1, 0.42 * t))),
      n.behavior === "readable-dash" &&
        (d = -(n.age % 3.2 > 1.25 && n.age % 3.2 < 1.72 ? 235 : 86) * n.moveFactor),
      n.behavior === "shallow-feint" &&
        ((d = n.age < 0.7 ? -145 : n.age < 1.15 ? -205 : -155),
        (n.y = n.base + Math.sin(Math.min(n.age, 1.4) * Math.PI) * 42)),
      n.behavior === "paired-crossfire" &&
        ((d = n.age < 0.8 ? -118 : -76),
        (n.y = n.base + Math.sin(n.age * 1.35) * 18)),
      n.behavior === "lane-correction" &&
        ((d = -138),
        !n.laneCorrected &&
          w &&
          ((n.laneTarget = fe(r.y, n.h, 68, 472)), (n.laneCorrected = !0)),
        n.laneCorrected &&
          (n.y += (n.laneTarget - n.y) * Math.min(1, t * 2.2))),
      n.behavior === "staggered-pincer" &&
        ((d = -132),
        (n.y = n.base + Math.sin(n.age * 2 + (n.entryOffset || 0) * 3) * 34)),
      n.behavior === "shield-escort" &&
        ((d = -74),
        (n.y = n.base + Math.sin(n.age * 0.9) * 9)),
      n.behavior === "crossing-weave" &&
        ((d = -120),
        (n.y = n.base + Math.sin(n.age * 2.2 + (n.entryOffset || 0) * 4) * 68)),
      n.behavior === "broad-sweep" &&
        ((d = -86), (n.y = n.base + Math.sin(n.age * 1.1) * 76)),
      n.pattern === "rift-manta" &&
        ((d = -82), (n.y = n.base + Math.sin(n.age * 1.15) * 62)),
      n.pattern === "null-sower" &&
        ((d = n.charge > 0 ? -42 : -66),
        (n.y = n.base + Math.sin(n.age * 0.82) * 22)),
      n.pattern === "warden-anchor" &&
        (d = advanceWarden(n, t, r.y, !!n.anchorTarget).speed),
      n.pattern === "x1x-leech" &&
        ((n.leechTarget = n.carryingCore
          ? null
          : a.pickups.find((pickup) => pickup.type === "core" && !pickup.dead && !pickup.stolen)),
        (d = n.carryingCore ? 245 : -152),
        n.leechTarget
          ? ((n.y += (n.leechTarget.y - n.y) * Math.min(1, t * 3.2)),
            Math.abs(n.x - n.leechTarget.x) < 48 &&
              Math.abs(n.y - n.leechTarget.y) < 42 &&
              ((n.leechTarget.stolen = !0),
              (n.leechTarget.dead = !0),
              (n.carryingCore = !0),
              (n.leechTarget = null),
              g("X1X STOLEN // INTERCEPT", 2, "critical"),
              u.sfx("warning")))
          : !n.carryingCore && (n.y = n.base + Math.sin(n.age * 2.4) * 24),
        n.carryingCore && n.x > 1030 &&
          ((n.escaped = !0),
          (n.carryingCore = !1),
          (n.hp = 0),
          loseLevelX1x(e.x1xLevel),
          e.objective?.target === "x1x-leech" && (e.objective.status = "missed"),
          g("X1X LOST", 2, "critical"))),
      n.pattern === "arc-lancer")
    ) {
      const x = Et(n, t, w);
      ((d = x.dash ? -310 : -78), x.release && Le(n), (n.y = n.base));
    }
    if (n.pattern === "phase-halo") {
      const phase = phaseHaloStep(
        n,
        t,
        r.y,
        generatedCombatBounds.top + n.readableH / 2,
        generatedCombatBounds.bottom - n.readableH / 2,
      );
      d = phase.speed;
      if (phase.release) {
        Le(n, -0.14);
        Le(n, 0.14);
      }
    }
    if (n.pattern === "coil-viper") {
      const coil = coilViperStep(n, t);
      d = coil.speed;
      n.y = n.base + coil.offset;
      if (coil.release) {
        const origin = vt(n);
        D({
          ...origin,
          vx: -190 * (n.projectileFactor || 1),
          vy: 0,
          r: 8,
          color: "#66f7e8",
          kind: "coil-pulse",
          originY: origin.y,
          waveAmp: 42,
          waveFreq: 7,
          age: 0,
        });
      }
    }
    if (n.pattern === "fork-hunter") {
      const fork = forkHunterStep(n, t, r.y);
      d = fork.speed;
      if (fork.release) D({ ...makeForkSlug(n, n.projectileFactor), ...vt(n) });
    }
    if (n.pattern === "orbit-razor") {
      const orbit = orbitRazorStep(n, t);
      d = orbit.speed;
      n.y = n.base + orbit.offset;
      if (orbit.release) D({ ...makeOrbitBlade(n, n.projectileFactor), ...vt(n) });
    }
    const attackPattern = n.attackPattern || n.pattern;
    if (
      (St(n, t, w, n.hp > 0) && Le(n),
      Xt(attackPattern) && attackPattern !== "arc-lancer")
    ) {
      const x = xt(n, attackPattern, t, w, n.hp > 0, n.cooldownFactor || 1);
      if (
        ((n.shot = x.shot),
        (n.charge = x.charge),
        (n.telegraph = n.charge),
        x.release)
      ) {
        const attackOffset = Number(n.attackOffset) || 0,
          V = (
          n.attackStyle === "paired-crossfire"
            ? [-0.16, 0.16]
            : attackPattern === "elite"
              ? [-0.25, 0, 0.25]
              : attackPattern === "weaver"
                ? [-0.11, 0.11]
                : [0]
          ).map((angle) => angle + attackOffset);
        if (attackPattern === "null-sower") deployNullSeed(n);
        else for (const _ of V) Le(n, _);
        (n.pattern === "rift-manta" &&
          ((n.pendingShots = 1), (n.pendingShotDelay = 0.11)),
          n.pattern === "elite" && n.hp < n.maxHp / 2 && (n.shot = 1.1));
      }
    } else n.shot -= t;
    const generatedStage =
        a.progression.level > 1 &&
        a.progression.schedule?.choreography !== "level-one-copy",
      formationAttached =
        generatedStage &&
        n.formationOwned &&
        n.formationBeat &&
        n.age < n.formationBreakAt,
      enemyTop = generatedStage ? generatedCombatBounds.top : a.act === 1 ? 68 : 0,
      enemyBottom = generatedStage ? generatedCombatBounds.bottom : a.act === 1 ? 472 : G;

    if (
      formationAttached &&
      formationReleaseReady(n, w)
    )
      releaseFormationAttack(n);
    if (formationAttached) {
      const pose = formationMemberPose(
        n.formationBeat,
        n,
        Math.max(0, a.progression.levelTime - n.formationStartedAt),
      );
      n.formationTargetX = pose.x;
      n.formationTargetY = pose.y;
      n.x = pose.x;
      n.y = pose.y;
      n.base = pose.y;
      d = 0;
    }
    if (generatedStage)
      d = generatedSpeed(n.role, d, {
        telegraphing: n.telegraph > 0 || n.charge > 0,
        retreating: n.carryingCore === true,
      });
    if (generatedStage && n.behavior === "edge-anchor") {
      const targetY = n.anchorEdge === "ceiling"
          ? enemyTop + n.readableH / 2 + 8
          : enemyBottom - n.readableH / 2 - 8,
        targetX = 735 - (n.encounterPhase || 0) * 34;
      n.base = targetY;
      n.y += (targetY - n.y) * Math.min(1, t * 4.2);
      if (n.x > targetX)
        n.x = Math.max(targetX, n.x - 96 * (n.moveFactor || 1) * t);
      else n.x += (targetX - n.x) * Math.min(1, t * 3.4);
    } else if (!formationAttached) n.x += d * Hi(n.type) * (n.moveFactor || 1) * t;
    ((n.y = generatedStage
        ? clampEnemyVisual(n.y, n.h, n.readableH, enemyTop, enemyBottom)
        : fe(n.y, n.h, enemyTop, enemyBottom)),
      (n.base = generatedStage
        ? clampEnemyVisual(n.base, n.h, n.readableH, enemyTop, enemyBottom)
        : fe(n.base, n.h, enemyTop, enemyBottom)));
    if (formationAttached) {
      n.formationTargetX = n.x;
      n.formationTargetY = n.y;
    }
    generatedStage && reenterGeneratedEnemy(n);
  }
  const generatedStage =
    a.progression.level > 1 &&
    a.progression.schedule?.choreography !== "level-one-copy";
  if (generatedStage)
    coordinateWings(
      a.enemies.filter((enemy) => !enemy.formationOwned || enemy.formationDetached),
      t,
      generatedCombatBounds,
      {
      gain: 4.2 + Math.min(1.8, Math.max(0, a.progression.level - 2) * 0.12),
      maxXSpeed: 168 + Math.min(42, Math.max(0, a.progression.level - 2) * 4),
      maxYSpeed: 138 + Math.min(36, Math.max(0, a.progression.level - 2) * 3),
    });
  (separateEnemies(a.enemies, {
    top: generatedStage ? generatedCombatBounds.top : a.act === 1 ? 68 : 0,
    bottom: generatedStage ? generatedCombatBounds.bottom : a.act === 1 ? 472 : G,
    maxPush: 3,
    useReadableBounds: generatedStage,
  }),
    q(a.enemies, (n) => n.x > -100 && n.hp > 0),
    Da(t));
  for (const n of a.pbullets)
    if ((advancePlayerProjectile(n, t), n.kind === "missile")) {
      const w = wt(n, a.enemies, a.boss);
      Object.assign(n, Tt(n, w, t));
      const d = At(n, t);
      if (((n.trailClock = d.trailClock), d.emit)) {
        const x = Math.hypot(n.vx, n.vy);
        x > 0 &&
          Number.isFinite(x) &&
          P(e.movementTrails.length, 72) &&
          e.movementTrails.push({
            x: n.x - (n.vx / x) * 15,
            y: n.y - (n.vy / x) * 15,
            px: n.x,
            py: n.y,
            vx: -n.vx * 0.12,
            vy: -n.vy * 0.12 + (E() - 0.5) * 12,
            life: 0.48,
            maxLife: 0.48,
            s: 3 + E() * 2,
            diffuse: 10,
            color: E() > 0.5 ? "#c9d0d6" : "#68727d",
            kind: "missile-smoke",
          });
      }
    }
  const hostileCount = a.ebullets.length;
  for (let hostileIndex = 0; hostileIndex < hostileCount; hostileIndex++) {
    const n = a.ebullets[hostileIndex];
    if (n.kind === "coil-pulse") coilPulseStep(n, t);
    else if (n.kind === "orbit-blade") {
      n.age = (n.age || 0) + t;
      if (!orbitBladeStep(n, t)) n.dead = !0;
    } else if (n.kind === "boss-cinder") {
      n.age = (n.age || 0) + t;
      n.x += n.vx * t;
      n.y += n.vy * t;
      n.vy += n.gravity * t;
      if (n.y >= n.settleY) {
        n.y = n.settleY;
        n.vy = 0;
        n.vx *= Math.max(0, 1 - 5 * t);
        if (!n.settled) {
          n.settled = !0;
          n.settledAt = n.age;
        }
      }
      n.armed = n.settled === true && n.age - n.settledAt >= n.armAfter;
      n.r = n.armed ? 11 : 9;
      if (n.age >= n.life) n.dead = !0;
    } else ((n.x += n.vx * t), (n.y += n.vy * t), (n.age = (n.age || 0) + t));
    if (n.kind === "void-seed" && nullSeedStep(n, t)) {
      n.dead = !0;
      for (const petal of nullSeedBurst(n, n.projectileFactor))
        D(inheritFormationProjectileOwner(petal, n, e.progression.levelTime));
      I(n.x, n.y, "#ffbf57", 8, 0.6);
    }
  }
  (za(),
    q(
      a.pbullets,
      (n) =>
        n.damage > 0 &&
        Number.isFinite(n.x) &&
        Number.isFinite(n.y) &&
        Number.isFinite(n.vx) &&
        Number.isFinite(n.vy) &&
        n.x < 1040 &&
        n.y > -30 &&
        n.y < 570,
    ),
    q(
      a.ebullets,
      (n) =>
        !n.dead &&
        Number.isFinite(n.x) &&
        Number.isFinite(n.y) &&
        Number.isFinite(n.vx) &&
        Number.isFinite(n.vy) &&
        n.x > -40 &&
        n.x < 1040 &&
        n.y > -40 &&
        n.y < 580,
    ));
  for (const n of a.pickups) {
    if (n.dead) continue;
    ((n.x -= (n.dropSpeed || 88) * t), (n.age += t));
    // Pickups never drift toward the ship - you fly to them. But they must always
    // stay inside the band the ship can actually reach, which narrows when the act
    // changes, so re-clamp every frame instead of only at spawn.
    const reachY = clampPickupReachY(n.y, pickupReachBounds(), r.h ?? 18, n.h, -2);
    if (reachY !== n.y)
      n.y += Math.max(-PICKUP_REACH_CORRECTION * t,
        Math.min(PICKUP_REACH_CORRECTION * t, reachY - n.y));
    if (n.type === "core" && n.x < 170 && !n.escapeWarned) {
      n.escapeWarned = !0;
      g("X1X LEAVING RANGE", 1.25, "critical");
    }
    if (n.type === "core" && n.x <= -50) {
      n.dead = !0;
      loseLevelX1x(a.x1xLevel);
      continue;
    }
    if (!N(r, n, -2)) continue;
    if (n.type === "dash" && !grantDashInPlace(e.dash)) {
      if (!n.chargeNoticeAt || a.time - n.chargeNoticeAt > 1.25) {
        n.chargeNoticeAt = a.time;
        g("DASH ALREADY CHARGED · USE Y / F", 1.25, "upgrade");
      }
      continue;
    }
    n.dead = 1;
    if (n.type === "dash") {
      g("DASH CHARGED · Y / F", 2.4, "upgrade");
    } else if (n.type === "repair") {
      ((r.hp = Math.min(r.maxHp, r.hp + 2)),
        r.hp > 1 && (e.criticalArmed = !0),
        g("HULL REPAIR +2", 2, "upgrade"));
    } else if (n.type === "missile-ammo") {
      const added = grantMissileAmmo(r, n.amount);
      g(
        added > 0 ? `MISSILES +${added} · ${r.missileAmmo} LOADED` : "MISSILES FULL · 40",
        2.4,
        "upgrade",
      );
      u.sfx("upgrade");
    } else if (["trident", "seeker", "lance"].includes(n.type)) {
      const result = weaponPickup(r, n.type, 6, a.progression.level);
      a.score += 750;
      if (result.installed && result.upgrade === "missile") {
        r.missileTutorialDone = false;
        grantMissileAmmo(r);
        if (e.levelEnemiesDestroyed >= 24)
          e.missileAmmoDropsThisLevel = Math.max(1, e.missileAmmoDropsThisLevel);
      }
      g(
        result.installed && result.upgrade === "missile"
          ? "MISSILES UNLOCKED · +20 · PRESS X TO FIRE"
          : result.installed
            ? `${weaponName(n.type)} AUTO-INSTALLED`
            : `${weaponName(n.type)} SURGE · 6 SEC`,
        result.installed && result.upgrade === "missile" ? 4.5 : 2.5,
        "upgrade",
      );
    } else if (["shield-cell", "overdrive"].includes(n.type)) {
      ga(r, n.type);
      g(
        {
          "shield-cell": "SHIELD · 3 HITS",
          overdrive: "OVERDRIVE · RAPID FIRE",
        }[n.type],
        2.3,
        "upgrade",
      );
    } else {
      const x = n.progressAmount ?? (n.type === "cache" ? 2 : n.type === "signal" ? 1 : 0);
      if (n.type === "core") {
        x1xCollect(a.x1xStreak);
        collectLevelX1x(a.x1xLevel);
        if (
          !a.x1xAllAnnounced &&
          (a.x1xLevel?.collected || 0) >= (a.x1xLevel?.threshold || 30)
        ) {
          a.x1xAllAnnounced = true;
          u.announce("announcer-all-cores");
          g("ALL X1X CORES COLLECTED!", 3.2, "upgrade");
        }
        const streakBonus = Math.max(0, a.x1xStreak.count - 1) * 250;
        a.score += 250 + streakBonus;
        g(
          a.x1xStreak.count > 1 ? `X1X STREAK ×${a.x1xStreak.count}` : "X1X +1",
          2.4,
          "upgrade",
        );
      } else {
        const progress = collectWeaponProgress(r, x, a.progression.level);
        a.score += pe("pickup", x * 100, a.chain.multiplier);
        if (progress.installed.length) {
          const names = progress.installed.map((id) => weaponName(id));
          const missilesInstalled = progress.installed.includes("missile");
          if (missilesInstalled) {
            r.missileTutorialDone = false;
            grantMissileAmmo(r);
            if (e.levelEnemiesDestroyed >= 24)
              e.missileAmmoDropsThisLevel = Math.max(1, e.missileAmmoDropsThisLevel);
          }
          e.readyCueIssued = !0;
          e.readyPulse = 2.2;
          e.seekerWarningAt = -1;
          g(
            missilesInstalled
              ? "MISSILES UNLOCKED · +20 · PRESS X TO FIRE"
              : `${names.join(" + ")} AUTO-INSTALLED`,
            missilesInstalled ? 4.5 : 3,
            "upgrade",
          );
          u.sfx("upgrade");
        } else if (progress.next)
          g(
            `${progress.next.name.replace(" POD", "").replace(" CORE", "")} PROGRESS ${progress.next.progress}/${progress.next.cost}`,
            2.5,
            "upgrade",
          );
        else g("ARSENAL MAX · WEAPON SURGES ACTIVE", 2.5, "upgrade");
      }
    }
    (u.sfx(n.type === "repair" ? "repair" : n.type === "core" ? "upgrade" : "pickup"),
      I(n.x, n.y, n.type === "repair" ? "#72f6de" : "#ffd45b", 18));
  }
  (q(a.pickups, (n) => !n.dead && n.x > -50),
    lt(t),
    u.update(a.boss ? "boss" : a.act));
}
function Da(t) {
  const a = e.boss;
  if (!a || a.defeated) return;
  a.age += t;
  a.flash = Math.max(0, a.flash - t);
  a.weakFlash = Math.max(0, (a.weakFlash || 0) - t);
  a.recovery = Math.max(0, (a.recovery || 0) - t);
  if (a.id) {
    const movement = bossMove(a.id, a.phase, a.age, e.player.y);
    a.x += (movement.x - a.x) * t * 0.9;
    a.y += (movement.y - a.y) * t * 1.4;
  } else {
    a.x += (785 - a.x) * t * 0.65;
    a.y = 270 + Math.sin(a.age * (a.phase === 3 ? 1.35 : 0.8)) * 75;
  }
  const r = a.phase;
  a.phase = yt(a.hp, a.maxHp);
  a.attackPattern = a.id ? bossPlan(a.id, a.phase, e.player.y, e.progression.level) : null;
  const i = bt(a.phase, a.shot, r, a.charge);
  ((a.shot = i.shot),
    (a.charge = i.charge),
    i.changed &&
      (a.arms--,
      (a.telegraph = 0),
      (a.recovery = 0),
      (a.attackEpoch = (a.attackEpoch || 0) + 1),
      (e.ebullets = a.id
        ? e.ebullets.filter((bullet) => bullet.ownerBossId !== a.id)
        : []),
      (e.shake = 8),
      (e.flash = 0.2),
      g(`${a.name || "WARDEN"} PHASE ${a.phase}`, 2, "critical"),
      u.sfx("phase")));
  const readableHalfWidth = Math.max(80, (a.renderWidth || a.w || 170) / 2),
    l = a.x - readableHalfWidth >= 0 && a.x + readableHalfWidth <= B,
    o = a.id
      ? bossCycle(a, a.id, a.phase, i.changed ? 0 : t, l, e.progression.level)
      : It(a, a.phase, i.changed ? 0 : t, l);
  if (
    ((a.shot = o.shot),
    (a.charge = o.charge),
    (a.telegraph = a.charge),
    !o.release)
  )
    return;
  a.recovery = BOSS_RECOVERY_WINDOW;
  if (a.id) {
    a.attackEpoch = (a.attackEpoch || 0) + 1;
    for (const bullet of bossShots(a.id, a.phase, a.age, a, e.player.y, e.progression.level))
      D(bullet);
  } else {
    const m = kt(a);
    if (a.phase === 1) {
      const c = Math.round(e.player.y / 68) * 68;
      for (let h = 66; h < 500; h += 68)
        Math.abs(h - c) > 45 &&
          D({ x: m.x, y: h, vx: -300, vy: 0, r: 7, color: "#66f7e8" });
    } else if (a.phase === 2)
      for (let c = -3; c <= 3; c++)
        D({ ...m, vx: -205, vy: c * 42, r: 6, color: "#ffc85a" });
    else
      for (let c = 0; c < 14; c++) {
        const h = (c * Math.PI) / 7 + a.age * 0.4;
        D({
          ...m,
          vx: Math.cos(h) * 150 - 55,
          vy: Math.sin(h) * 150,
          r: 5,
          color: "#ff4f78",
        });
      }
  }
}
function Oa(t, a, r = 3) {
  const i = (a.r || 5) * 2;
  return (
    Math.abs(t.x - a.x) < (t.w + i) / 2 - r &&
    Math.abs(t.y - a.y) < (t.h + i) / 2 - r
  );
}
function za() {
  const t = e,
    a = t.player;
  for (const r of t.pbullets) {
    let i = !1,
      l = "impact-light";
    for (const o of t.enemies)
      if (r.damage > 0 && o.hp > 0 && N(r, o, 2)) {
        const m =
          o.type === "bulwark" && !o.copiedLevelOne ? xa(r.damage, o.shieldClosed) : r.damage;
        const linked =
          o.protectedBy?.hp > 0 &&
          Math.hypot(o.x - o.protectedBy.x, o.y - o.protectedBy.y) <= 290;
        o.hp = anchorDamage(o.hp, m, linked);
        const c = aa(o.type, o.hp / o.maxHp);
        ((o.flash = c.flash),
          (o.recoil = c.recoil),
          (o.hitArcRemaining = c.electricArc ? 0.09 : 0),
          (o.damageTier =
            o.hp / o.maxHp < 0.3 ? 2 : o.hp / o.maxHp < 0.6 ? 1 : 0),
          (o.damageClock ||= 0),
          (l = linked ? "impact-armor" : c.impactSound),
          (t.shake = Math.max(t.shake, c.cameraKick)),
          t.time - (t.hitStopAt ?? -1) > 0.04 &&
            ((t.freeze = Math.max(
              t.freeze,
              c.cameraKick >= 0.8 ? 0.01 : 0.008,
            )),
            (t.hitStopAt = t.time)),
          r.kind !== "missile" &&
            I(r.x, r.y, c.electricArc ? "#66f7e8" : "#fff4c2", 3),
          (i = !0),
          o.hp <= 0 && Ba(o),
          r.pierce ? r.pierce-- : (r.damage = 0));
        break;
      }
    if (t.boss && !t.boss.defeated && r.damage > 0) {
      const weakPoint = bossWeak(
          t.boss.id || "exit-warden",
          t.boss.phase,
          t.boss.age,
          t.boss,
        ),
        struckWeakPoint = weakHit(r, t.boss, weakPoint),
        bodyHit = N(r, t.boss, 12),
        approachingWeakPoint = weakApproach(r, weakPoint);
      if (struckWeakPoint || (bodyHit && !approachingWeakPoint)) {
        const projectileDamage = consumeBossHit(r),
        damage = struckWeakPoint ? weakDamage(projectileDamage, weakPoint) : projectileDamage,
        hpBefore = t.boss.hp,
        phaseBefore = yt(hpBefore, t.boss.maxHp),
        o = Mt(t.boss, damage),
        phaseAfter = yt(t.boss.hp, t.boss.maxHp);
      o.hit &&
        ((t.score += bossScore(hpBefore - t.boss.hp, phaseBefore, phaseAfter)),
        phaseAfter > phaseBefore &&
          (g("BOSS PHASE BREAK · +1,500", 2, "critical"),
          (t.chainPulse = Math.max(t.chainPulse, 0.75))),
        (t.boss.flash = 0.07),
        struckWeakPoint &&
          ((t.boss.weakFlash = 0.16),
          (t.boss.weakHits = (t.boss.weakHits || 0) + 1),
          I(weakPoint.x, weakPoint.y, weakPoint.color, 8, 0.8)),
        (t.freeze = Math.max(t.freeze, struckWeakPoint ? 0.018 : 0.01)),
        (t.shake = Math.max(t.shake, struckWeakPoint ? 1.4 : 0.8)),
        (l = struckWeakPoint ? "impact-electric" : "impact-armor"),
        r.kind !== "missile" &&
          I(
            struckWeakPoint ? weakPoint.x : r.x,
            struckWeakPoint ? weakPoint.y : r.y,
            struckWeakPoint ? weakPoint.color : "#79f7e8",
            struckWeakPoint ? 6 : 3,
          ),
        (i = !0),
        o.defeated && ot());
      }
    }
    i &&
      (u.playImpact(r.kind === "missile" ? "impact-armor" : l),
      r.kind === "missile" &&
        ((t.shake = Math.max(t.shake, 3)), I(r.x, r.y, "#ff9f55", 14, 0.72)));
  }
  if (t.status === "playing" && !dashIsSafe(t.dash)) {
    for (const r of t.pickups)
      !r.dead &&
        ["shield-cell", "overdrive"].includes(r.type) &&
        N(a, r, -2) &&
        (ga(a, r.type),
        (r.dead = 1),
        (r.x = -100),
        g(
          r.type === "shield-cell" ? "SHIELD · 3 HITS" : "OVERDRIVE · RAPID FIRE",
          2,
          "upgrade",
        ),
        u.sfx("pickup"));
    for (const r of t.ebullets)
      !r.dead && hostileCanDamage(r) && Oa(a, r) && ((r.dead = !0), Re("hostile-bullet"));
    for (const r of t.enemies)
      N(a, r, 7) &&
        (r.type === "x1x-leech" && r.carryingCore && A(r.x, r.y, "core", { recovered: !0 }),
        (r.carryingCore = !1),
        (r.hp = 0),
        Re("enemy-collision"));
    for (const r of t.hazards) N(a, r, 8) && Re("environmental-hazard");
  }
}
function Ba(t, cause = "weapon") {
  if (t.killed) return;
  t.killed = !0;
  const a = na(t.type),
    previousMultiplier = e.chain.multiplier;
  e.chain = Kt(e.chain);
  const scoreGain = pe("enemy", t.score, e.chain.multiplier),
    multiplierIncreased = e.chain.multiplier > previousMultiplier;
  e.score += scoreGain;
  if (P(e.scoreBursts, 18))
    e.scoreBursts.push(
      createArcadeScoreBurst(t.x, t.y, scoreGain, e.chain.multiplier, multiplierIncreased),
    );
  if (multiplierIncreased) e.chainPulse = 0.55;
  if (
    (e.enemiesDestroyed++,
    e.levelEnemiesDestroyed++,
    progressObjective(t.type),
    queueX1xDrop(e.x1xLevel) && e.x1xDropQueue.push({ x: t.x, y: t.y }),
    (e.freeze = t.type === "elite" ? 0.08 : 0.025),
    (e.shake = Math.max(e.shake, a.shake)),
    I(
      t.x,
      t.y,
      a.kind === "electric"
        ? "#66f7e8"
        : t.type === "elite"
          ? "#72f6de"
          : "#ffbd5a",
      a.chunks + a.sparks,
      t.type === "elite" ? 1.5 : 1,
    ),
    cause !== "dash" && u.sfx(a.sound),
    t.type === "splitter" && !t.copiedLevelOne)
  ) {
    const progression = e.progression,
      activeIndex = Math.max(
        0,
        Math.min(4, progression.wave - (progression.encounterPhase === 0 ? 1 : 0)),
      ),
      encounterCap = progression.schedule?.waves?.[activeIndex]?.maxConcurrent || 12,
      activeEnemies = e.enemies.reduce(
        (count, enemy) => count + (enemy !== t && !enemy.killed && enemy.hp > 0 ? 1 : 0),
        0,
      );
    for (const i of va(t, activeEnemies, encounterCap))
      f(i.type, i.x, i.y, {
        pattern: "sine",
        variantChild: !0,
        attackDelay: i.attackDelay,
        split: !0,
      });
  }
  if (t.type === "x1x-leech" && t.carryingCore) {
    ((t.carryingCore = !1),
      A(t.x, t.y, "core", { recovered: !0 }),
      g("X1X RECOVERED", 2, "upgrade"));
  }
  if (t.type === "warden-anchor" && t.anchorTarget) t.anchorTarget.protectedBy = null;
  const weaponDrop = weaponDropForKill(
    e.enemiesDestroyed,
    t.type,
    e.player,
    e.progression.level,
  );
  if (weaponDrop)
    A(t.x, t.y, weaponDrop.type, {
      label: `${weaponDrop.weapon} ${weaponDrop.type === "cache" ? "CACHE" : "PARTS"} · +${weaponDrop.amount}`,
      weaponTarget: weaponDrop.weapon,
      progressAmount: weaponDrop.amount,
    });
  const activeMissileAmmoPickup = e.pickups.some((pickup) => pickup.type === "missile-ammo"),
    missileAmmoDrop = activeMissileAmmoPickup
      ? null
      : missileAmmoDropForKill(e.levelEnemiesDestroyed, e.player, e.missileAmmoDropsThisLevel);
  if (missileAmmoDrop) {
    e.missileAmmoDropsThisLevel++;
    A(t.x + (weaponDrop ? 44 : 0), t.y, missileAmmoDrop.type, {
      amount: missileAmmoDrop.amount,
      label: missileAmmoDrop.label,
    });
  }
  const powerupDrop = powerupDropForKill(e.enemiesDestroyed),
    occupiedDropSlots = Number(Boolean(weaponDrop)) + Number(Boolean(missileAmmoDrop));
  if (powerupDrop) A(t.x + occupiedDropSlots * 44, t.y, powerupDrop);
  if (shouldDropDashPickupInPlace(e.dash, e.enemiesDestroyed))
    A(t.x + (occupiedDropSlots + Number(Boolean(powerupDrop))) * 44, t.y, "dash", {
      dropSpeed: 76,
    });
}
function Re(t) {
  const a = e.player;
  if (ba(a)) {
    (g("SHIELD CELL ABSORBED HIT", 1.5, "critical"), u.sfx("impact"));
    return;
  }
  const r = a.hp;
  if (!Nt(a)) return;
  const i = sa(r, a.hp, e.criticalArmed);
  if (
    ((e.criticalArmed = i.armed),
    i.trigger && R(Ke()),
    (e.chain = $e(e.chain)),
    Bt(e, t),
    e.damageTaken++,
    (e.shake = 7),
    (e.flash = 0.16),
    (e.hullFlash = 0.42),
    u.sfx("damage"),
    I(a.x, a.y, "#ff496f", 20),
    a.hp <= 0)
  ) {
    if ((a.lives--, e.livesLost++, Ne(a.lives <= 0))) return;
  }
}
function ot() {
  const t = e.boss;
  !t?.defeated ||
    e.terminal ||
    (u.stopBoost(),
    (e.score += pe("boss", 25e3, e.chain.multiplier)),
    pa(e.progression),
    (e.status = "victory"),
    (e.terminal = qe("victory", e.runGeneration)),
    (e.pbullets = []),
    (e.ebullets = []),
    (e.movementTrails.length = 0),
    (e.player.boosting = !1),
    ge(e.player),
    (e.shake = 12),
    (e.flash = 0.6),
    (t.charge = t.telegraph = 0),
    I(t.x, t.y, "#ffd45b", 110, 2),
    u.sfx("bigboom"));
}
function Ne(finalLife = false) {
  if (e.terminal) return false;
  e.announcement = ve();
  e.banner = 0;
  e.bannerText = "";
  e.bannerPriority = 0;
  u.announce("announcer-incinerated");
  (u.stopBoost(),
    (e.status = finalLife ? "gameover-pending" : "life-lost-pending"),
    (e.terminal = qe(finalLife ? "gameover" : "life-lost", e.runGeneration)),
    (e.pbullets = []),
    (e.ebullets = []),
    (e.movementTrails.length = 0),
    (e.player.boosting = !1),
    ge(e.player),
    (e.deathElapsed = 0),
    (e.deathChunks = ia(e.player, se(e.player))),
    u.setSection("gameover"),
    u.sfx("pixel-death"));
  return true;
}
function respawnAfterDeath() {
  const player = e.player;
  ((e.terminal = null),
    (e.status = "playing"),
    (e.deathChunks = []),
    (e.deathElapsed = 0),
    (player.hp = player.maxHp),
    (e.criticalArmed = !0),
    (player.x = 105),
    (player.y = 270),
    (player.vx = player.vy = 0),
    (player.inv = 3),
    (player.boosting = !1),
    (player.trailClock = 0),
    M(player),
    ge(player),
    (e.movementTrails.length = 0),
    (e.ebullets = []),
    qt(e),
    u.setSection(
      e.boss && !e.boss.defeated
        ? "boss"
        : e.progression.level === 1
          ? "level1"
          : "level2",
    ));
  ((e.readyPulse = 2),
    (e.respawnTeachingPending = !0),
    g("READY?!", 2, "upgrade"),
    u.announce("announcer-ready"));
}
function lt(t) {
  Rt(e.particles, t);
  advanceArcadeScoreBurstsInPlace(e.scoreBursts, t);
}
function qa(t) {
  const a = e.runGeneration,
    r = Lt(e.terminal, t, a);
  r.cancelled ||
    ((e.terminal = r.state),
    (e.time += t),
    (e.deathElapsed += t),
    (e.shake = Math.max(0, e.shake - t * 14)),
    (e.flash = Math.max(0, e.flash - t)),
    (e.hullFlash = Math.max(0, e.hullFlash - t)),
    e.boss && (e.boss.flash = Math.max(0, e.boss.flash - t)),
    Ye(e.deathChunks, t),
    lt(t),
    r.finish &&
      (Li(r.state.kind) === "respawn"
        ? respawnAfterDeath()
        : Fa(Li(r.state.kind) === "victory")));
}
function Fa(t) {
  if (!e.terminal || e.terminal.generation !== e.runGeneration) return;
  e.terminal = null;
  const a =
    {
      "hostile-bullet": "HOSTILE FIRE",
      "enemy-collision": "ENEMY COLLISION",
      "environmental-hazard": "ENVIRONMENTAL HAZARD",
    }[e.lastDamageCause] || "COMBAT DAMAGE";
  if (t) {
    e.x1xBonus = settleLevelX1x(e.score, e.x1xLevel);
    e.score = e.x1xBonus.score;
  }
  (t
    ? ((e.status = "level-cleared"),
      (e.bestScore = Math.max(e.bestScore, e.score)),
      u.setSection("victory"),
      (document.querySelector("#end-kicker").textContent =
        `LEVEL ${e.progression.level} CLEARED`),
      (document.querySelector("#end-title").textContent = "SECTOR BROKEN"),
      (document.querySelector("#end-copy").textContent = e.x1xBonus.earned
        ? `X1X ${e.x1xBonus.collected}/${e.x1xBonus.threshold} · ${e.x1xBonus.multiplier}× WAVE SCORE · +${e.x1xBonus.bonus.toLocaleString()}`
        : `X1X ${e.x1xBonus.collected}/${e.x1xBonus.threshold} · COLLECT ${e.x1xBonus.threshold} FOR 10× SCORE`),
      (document.querySelector("#end-score").textContent =
        `SCORE ${e.score.toLocaleString()}`),
      (document.querySelector("#end-best").textContent =
        `BEST ${e.bestScore.toLocaleString()}`),
      document.querySelector("#new-best").classList.add("hidden"),
      (document.querySelector("#end-stats").textContent =
        `KILLS ${e.enemiesDestroyed} \xB7 MAX CHAIN ${e.chain.maxChain} \xB7 HITS TAKEN ${e.damageTaken}`),
      window.dispatchEvent(new CustomEvent("moltwing:level-cleared", {
        detail: {
          level: e.progression.level,
          score: e.score,
          x1xCollected: e.x1xLevel?.collected || 0,
          x1xRequired: e.x1xLevel?.threshold || 30,
          x1xAvailable: e.x1xLevel?.available || 34,
        },
      })),
      (document.querySelector("#next-level").textContent = "NEXT LEVEL"),
      document.querySelector("#next-level").classList.remove("hidden"),
      (document.querySelector("#restart").textContent = "RESTART RUN"))
    : ((e.status = "gameover"),
      (e.results = Ft(
        { score: e.score, settled: e.results, preview: s !== null },
        localStorage,
      )),
      (e.bestScore = e.results.best),
      (document.querySelector("#end-kicker").textContent =
        "MOLTLING SIGNAL LOST"),
      (document.querySelector("#end-title").textContent = "INCINERATED!"),
      (document.querySelector("#end-copy").textContent =
        `MoltWing lost to ${a}.`),
      (document.querySelector("#end-score").textContent =
        `SCORE ${e.results.score.toLocaleString()}`),
      (document.querySelector("#end-best").textContent =
        `BEST ${e.results.best.toLocaleString()}`),
      document
        .querySelector("#new-best")
        .classList.toggle("hidden", !e.results.newBest),
      (document.querySelector("#end-stats").textContent =
        `LEVEL ${e.progression.furthestLevel} \xB7 ${e.boss ? `BOSS P${e.boss.phase}` : "NO BOSS"} \xB7 CHAIN ${e.chain.maxChain} \xB7 ${Math.ceil(e.time)}S`),
      (document.querySelector("#next-level").textContent =
        e.progression.level === 1 ? "CONTINUE LEVEL · FREE" : "CONTINUE · 0.05 XNT"),
      window.__moltwingContinue?.present(e.progression.level),
      document.querySelector("#next-level").classList.remove("hidden"),
      (document.querySelector("#restart").textContent = "RESTART RUN")),
    document.querySelector("#skull").classList.toggle("hidden", t),
    document.querySelector("#end").classList.remove("hidden"),
    (T = !1));
  window.dispatchEvent(
    new CustomEvent("moltwing:score-settled", {
      detail: {
        score: e.score,
        level: e.progression.level,
        x1xCollected: e.x1xLevel?.collected || 0,
        x1xAvailable: e.x1xLevel?.available || 34,
        multiplier: e.x1xBonus?.earned ? e.x1xBonus.multiplier : 1,
      },
    }),
  );
}
if (s !== null) {
  if (
    ((e.started = !0),
    document.querySelector("#start").classList.add("hidden"),
    te(true),
    s === "ready" && beginCanonicalWaveReady(1),
    s !== "ready" && (e.banner = 0),
    s === "chain" &&
      ((e.chain = {
        kills: 4,
        remaining: 2.1,
        multiplier: 1.5,
        maxChain: 4,
        maxMultiplier: 1.5,
      }),
      (e.score = 1640)),
    s === "chainmax" &&
      ((e.chain = {
        kills: 16,
        remaining: 1.4,
        multiplier: 3,
        maxChain: 16,
        maxMultiplier: 3,
      }),
      (e.score = 9820),
      (e.chainPulse = 0.4)),
    (e.tutorial = s === "early" ? 7 : 0),
    /^waveenv[1-5]$/.test(s) &&
      (() => {
        const t = Number(s.at(-1)),
          a = da(2),
          r = t * 10;
        Object.assign(e.progression, {
          level: 2,
          wave: t,
          waveStartedAt: r - 5,
          levelTime: r,
          levelSeed: a.seed,
          phase: "combat",
          schedule: a,
          furthestLevel: 2,
        });
      })(),
    s === "waveenvmotion" &&
      (() => {
        const schedule = da(2);
        Object.assign(e.progression, {
          level: 2,
          wave: 2,
          waveStartedAt: 15,
          levelTime: 20,
          levelSeed: schedule.seed,
          phase: "combat",
          schedule,
          furthestLevel: 2,
        });
        e.worldDistance = e.pWorldDistance = 20 * y;
      })(),
    (s === "encounter2" || s === "encounter2anchor") &&
      (() => {
        const schedule = buildLevelOneChoreographySchedule(2),
          startEvent = s === "encounter2anchor" ? 3 : 0,
          copiedTimeline = createCopiedTimeline(schedule);
        copiedTimeline.cursor = startEvent;
        Object.assign(e.progression, {
          level: 2,
          wave: startEvent,
          levelTime: Math.max(0, schedule.events[startEvent].at - 0.05),
          levelSeed: schedule.seed,
          phase: "combat",
          schedule,
          copiedTimeline,
          furthestLevel: 2,
          breatherRemaining: 0,
          breathersUsed: 0,
        });
        e.eventIndex = C.length;
        e.zone = schedule.theme.replaceAll("-", " ").toUpperCase();
        e.player.inv = 3;
      })(),
    (s === "endless3" || s === "campaign-level") &&
      (() => {
        const params = new URLSearchParams(location.search),
          requestedLevel = Number(params.get("qaLevel")),
          previewLevel = s === "campaign-level"
            ? Math.min(100, Math.max(2, Math.floor(requestedLevel) || 2))
            : 3,
          schedule = buildLevelOneChoreographySchedule(previewLevel),
          copiedTimeline = createCopiedTimeline(schedule);
        Object.assign(e.progression, {
          level: previewLevel,
          wave: 0,
          levelTime: 0,
          levelSeed: schedule.seed,
          phase: "combat",
          schedule,
          copiedTimeline,
          furthestLevel: previewLevel,
          breatherRemaining: 0,
          breathersUsed: 0,
        });
        e.eventIndex = C.length;
        e.zone = schedule.theme.replaceAll("-", " ").toUpperCase();
        e.player.inv = 3;
        if (params.get("qaArsenal") === "full")
          e.player.upgrades = ["spread", "missile", "laser"];
      })(),
    s === "encounter3" &&
      (() => {
        const schedule = buildFormationSchedule(da(3));
        Object.assign(e.progression, {
          level: 3,
          wave: 0,
          encounterPhase: 0,
          waveStartedAt: 0,
          levelTime: 0,
          levelSeed: schedule.seed,
          phase: "combat",
          schedule,
          furthestLevel: 3,
          breatherRemaining: 0,
          breathersUsed: 0,
        });
        e.eventIndex = C.length;
        e.zone = schedule.theme.replaceAll("-", " ").toUpperCase();
        e.player.inv = 3;
      })(),
    s === "encounter3row" &&
      (() => {
        const schedule = buildFormationSchedule(da(3)),
          formationDirector = createFormationDirector(schedule);
        formationDirector.cursor = formationDirector.pending.findIndex(({ beat }) => beat.index >= 5);
        Object.assign(e.progression, {
          level: 3,
          wave: 4,
          encounterPhase: 0,
          waveStartedAt: 0,
          levelTime: schedule.waves[4].at - 0.05,
          levelSeed: schedule.seed,
          phase: "combat",
          schedule,
          formationDirector,
          furthestLevel: 3,
          breatherRemaining: 0,
          breathersUsed: 0,
        });
        e.eventIndex = C.length;
        e.zone = schedule.theme.replaceAll("-", " ").toUpperCase();
        e.player.inv = 3;
        e.freeze = Number.POSITIVE_INFINITY;
      })(),
    (s === "early" || s === "reduced") &&
      ((e.time = 18),
      (e.worldDistance = 18 * y),
      (e.eventIndex = 3),
      H("weave"),
      e.enemies.forEach((t, a) => (t.x = 610 + a * 55)),
      s === "reduced" && (e.reducedMotion = !0)),
    s === "scorebursts" &&
      ((e.time = 18),
      (e.worldDistance = 18 * y),
      (e.eventIndex = 3),
      H("weave"),
      e.enemies.forEach((enemy, index) => {
        enemy.x = 580 + index * 105;
        enemy.y = 160 + (index % 3) * 115;
      }),
      (e.scoreBursts = [
        createArcadeScoreBurst(580, 150, 100, 1, false),
        createArcadeScoreBurst(685, 265, 225, 1.5, true),
        createArcadeScoreBurst(790, 380, 400, 2, true),
      ])),
    s === "gate" &&
      ((e.time = 26),
      (e.worldDistance = 26 * y),
      (e.eventIndex = 4),
      H("turretGate"),
      e.enemies.forEach((t, a) => (t.x = 690 + a * 65))),
    s === "arm" &&
      ((e.time = 77.5),
      (e.worldDistance = 77.5 * y),
      (e.act = 1),
      (e.zone = S[1])),
    s === "mid" &&
      ((e.time = 99),
      (e.worldDistance = 99 * y),
      (e.act = 1),
      (e.zone = S[1]),
      (e.eventIndex = 13),
      H("elite"),
      (e.enemies[0].x = 760),
      (e.player.upgrades = ["spread", "missile"]),
      (e.player.shards = 3)),
    s === "dense" &&
      ((e.time = 128),
      (e.worldDistance = 128 * y),
      (e.act = 2),
      (e.zone = S[2]),
      H("gauntlet"),
      e.enemies.forEach((t, a) => (t.x = 570 + (a % 5) * 76))),
    s === "breach" &&
      ((e.time = 118),
      (e.worldDistance = 118 * y),
      (e.act = 2),
      (e.zone = S[2])),
    s === "fire" &&
      ((e.time = 18.2),
      (e.worldDistance = 18.2 * y),
      (e.player.inv = 0),
      st(e.player)),
    s === "projectiles" &&
      ((e.time = 99),
      (e.worldDistance = 99 * y),
      (e.act = 1),
      (e.zone = S[1]),
      e.pbullets.push(
        { x: 430, y: 220, vx: 720, vy: 0, w: 14, h: 4, damage: 1, pierce: 0, kind: "pulse" },
        { x: 480, y: 275, vx: 720, vy: -55, w: 23, h: 5, damage: 2, pierce: 2, kind: "laser" },
        { x: 530, y: 335, vx: 330, vy: 48, w: 20, h: 8, damage: 7, pierce: 0, kind: "missile" },
      )),
    s === "missile" &&
      ((e.time = 99),
      (e.worldDistance = 99 * y),
      (e.act = 1),
      (e.zone = S[1]),
      (e.player.upgrades = ["spread", "missile"]),
      f("elite", 690, 155, { pattern: "elite" }),
      it(e.player),
      e.pbullets.forEach((t, a) => {
        Object.assign(t, {
          x: 390 + a * 28,
          y: 260 - a * 22,
          vx: 315,
          vy: -98,
        });
        for (let r = 1; r <= 7; r++)
          e.particles.push({
            x: t.x - r * 9,
            y: t.y + r * 3,
            vx: -22,
            vy: 7,
            life: 0.2 - r * 0.01,
            s: 2,
            color: "#72f6de",
            kind: "exhaust",
          });
      })),
    s === "orbcharge" || s === "skimmercharge" || s === "elitecharge")
  ) {
    ((e.time = 99), (e.worldDistance = 99 * y), (e.act = 1), (e.zone = S[1]));
    const t = {
        orbcharge: "orb",
        skimmercharge: "skimmer",
        elitecharge: "elite",
      }[s],
      a = { orbcharge: "aim", skimmercharge: "skim", elitecharge: "elite" }[s];
    f(t, 690, 270, { pattern: a, charge: 0.25, telegraph: 0.25 });
  }
  if (s === "seekerimpact") {
    ((e.time = 99),
      (e.worldDistance = 99 * y),
      (e.act = 1),
      (e.zone = S[1]),
      f("elite", 700, 270, { pattern: "elite" }),
      I(610, 270, "#ff9f55", 14, 0.72));
    for (let t = 0; t < 10; t++)
      e.particles.push({
        x: 570 - t * 8,
        y: 270,
        vx: -22,
        vy: 0,
        life: 0.18 - t * 0.008,
        s: 2,
        color: "#72f6de",
        kind: "exhaust",
      });
  }
  (["boss", "boss2", "boss3", "boss2charge", "boss3charge"].includes(s) &&
    ((e.time = 151),
    (e.worldDistance = mt * y),
    (e.act = 2),
    (e.zone = S[2]),
    (e.eventIndex = C.length),
    ne(),
    (e.boss.x = 790),
    (e.player.upgrades = ["spread", "missile", "laser"]),
    (s === "boss2" || s === "boss2charge") &&
      ((e.boss.phase = 2), (e.boss.hp = e.boss.maxHp * 0.5)),
    (s === "boss3" || s === "boss3charge") &&
      ((e.boss.phase = 3), (e.boss.hp = e.boss.maxHp * 0.2)),
    s === "boss2charge" && (e.boss.charge = e.boss.telegraph = 0.3),
    s === "boss3charge" && (e.boss.charge = e.boss.telegraph = 0.35)),
    (s === "victory" || s === "victoryaftermath") &&
      ((e.time = 190),
      (e.act = 2),
      (e.zone = S[2]),
      ne(),
      (e.boss.x = 790),
      (e.boss.hp = 0),
      (e.boss.defeated = !0),
      ot(),
      s === "victoryaftermath" && (e.terminal.remaining = 1.4)),
    s === "lifelost" &&
      ((e.time = 80), (e.act = 1), (e.zone = S[1]), (e.player.lives = 2), Ne(false)),
    s === "gameover2" &&
      ((e.time = 80),
      (e.act = 1),
      (e.zone = S[1]),
      (e.progression.level = 2),
      (e.progression.furthestLevel = 2),
      (e.progression.schedule = da(2)),
      (e.player.lives = 0),
      Ne(true)),
    s === "gameover" &&
      ((e.time = 80), (e.act = 1), (e.zone = S[1]), (e.player.lives = 0), Ne(true)),
    s !== "waveenvmotion" &&
      s !== "wave1trace" &&
      s !== "encounter2" &&
      s !== "encounter2anchor" &&
      s !== "endless3" &&
      s !== "campaign-level" &&
      s !== "encounter3" &&
      s !== "encounter3row" &&
      (e.freeze = Number.POSITIVE_INFINITY));
}
if (s !== null && new URLSearchParams(location.search).has("qaSurvive"))
  e.player.inv = Number.POSITIVE_INFINITY;
if (s === "encounter3row")
  window.__startMoltwingEncounter = (running = true) => {
    e.freeze = running ? 0 : Number.POSITIVE_INFINITY;
    return true;
  };
if (s === "wave1trace" || s === "encounter2" || s === "encounter2anchor" || s === "endless3" || s === "campaign-level" || s === "encounter3" || s === "encounter3row")
  Object.defineProperty(window, "__moltwingEncounter", {
    configurable: true,
    get() {
      return {
        status: e.status,
        paused: e.paused,
        freeze: e.freeze,
        level: e.progression.level,
        time: e.time,
        worldDistance: e.worldDistance,
        eventIndex: e.eventIndex,
        wave: e.progression.wave,
        phase: e.progression.encounterPhase,
        levelTime: e.progression.levelTime,
        sceneTime: e.progression.sceneTime,
        player: { x: e.player.x, y: e.player.y, lives: e.player.lives, inv: e.player.inv },
        announcement: e.announcement?.title || e.bannerText || null,
        pickups: e.pickups.map((pickup) => ({
          type: pickup.type,
          age: Number((pickup.age || 0).toFixed(2)),
          x: Number(pickup.x.toFixed(1)),
          y: Number(pickup.y.toFixed(1)),
        })),
        terminal: e.terminal?.kind || null,
        boss: e.boss ? { hp: e.boss.hp, phase: e.boss.phase, defeated: e.boss.defeated } : null,
        hostileProjectiles: e.ebullets.length,
        scoreBursts: e.scoreBursts.map((burst) => ({
          text: burst.text,
          x: Number(burst.x.toFixed(1)),
          y: Number(burst.y.toFixed(1)),
          age: Number(burst.age.toFixed(2)),
          emphasized: burst.emphasized,
        })),
        projectiles: e.ebullets.map((bullet) => ({
          projectileId: bullet.projectileId || null,
          ownerEnemyId: bullet.ownerEnemyId || null,
          wingId: bullet.wingId || null,
          createdAt: Number.isFinite(bullet.createdAt) ? Number(bullet.createdAt.toFixed(3)) : null,
          kind: bullet.kind || "bolt",
        })),
        enemies: e.enemies.map((enemy) => ({
          enemyId: enemy.enemyId || null,
          wingId: enemy.wingId || null,
          wingSlot: enemy.wingSlot,
          wingOffsetX: enemy.wingOffsetX,
          wingOffsetY: enemy.wingOffsetY,
          formationState: enemy.formationDetached ? "break" : enemy.formationOwned ? "attached" : null,
          formationAttackAt: enemy.formationAttackAt,
          formationTargetX: enemy.formationTargetX,
          formationTargetY: enemy.formationTargetY,
          formationReleaseCount: enemy.formationReleaseCount || 0,
          lastFormationReleaseAt: enemy.lastFormationReleaseAt,
          type: enemy.type,
          visualType: enemy.visualType || enemy.type,
          copiedBaseType: enemy.copiedBaseType || null,
          role: enemy.role,
          threatCost: enemy.threatCost,
          pattern: enemy.pattern,
          maneuver: enemy.maneuver || null,
          copiedLevelOne: enemy.copiedLevelOne === true,
          anchorEdge: enemy.anchorEdge,
          launchEdge: enemy.launchEdge,
          reentryPasses: enemy.reentryPasses || 0,
          reentries: enemy.reentries || 0,
          age: Number(enemy.age.toFixed(2)),
          x: Number(enemy.x.toFixed(1)),
          y: Number(enemy.y.toFixed(1)),
          hp: enemy.hp,
          maxHp: enemy.maxHp,
          moveFactor: enemy.moveFactor,
          cooldownFactor: enemy.cooldownFactor,
          projectileFactor: enemy.projectileFactor,
        })),
      };
    },
  });
if (
  s === "boost" ||
  s === "boostburst" ||
  s === "trail" ||
  s === "boostempty"
) {
  const t = s === "boost" || s === "boostburst",
    a = e.player;
  ((e.time = 32),
    (e.worldDistance = 32 * y),
    (a.vx = t ? 520 : 280),
    (a.vy = -36),
    (a.boostEnergy = s === "boostempty" ? 0 : t ? 0.65 : 0.88),
    (a.boostCooldown = s === "boostempty" ? 0.34 : t ? 0.52 : 0),
    (a.boosting = t),
    (a.boostKick = s === "boostburst" ? 0.13 : 0));
  const r = me(se(a), a),
    i = t ? 48 : 24;
  for (let l = 0; l < i; l++) {
    he(
      e.movementTrails,
      1,
      {
        x: r.x - l * (t ? 1.45 : 2.5),
        y: r.y + Math.sin(l * 1.7) * (t ? 7 : 4),
      },
      a,
      t,
      E,
      72,
    );
    const o = e.movementTrails.at(-1);
    o.life = o.maxLife * (0.35 + 0.65 * (1 - l / i));
  }
  s === "boostempty" && (e.movementTrails.length = 0);
}
if (
  [
    "pattern-feint",
    "pattern-crossfire",
    "pattern-escort",
    "pattern-weave",
  ].includes(s)
) {
  e.enemies = [];
  const t = {
    "pattern-feint": ["dart", "shallow-feint"],
    "pattern-crossfire": ["orb", "paired-crossfire"],
    "pattern-escort": ["bulwark", "shield-escort"],
    "pattern-weave": ["weaver", "crossing-weave"],
  }[s];
  for (let a = 0; a < 4; a++)
    f(t[0], 620 + a * 78, 145 + (a % 2) * 210, {
      pattern: t[0],
      behavior: t[1],
      attackStyle: t[1],
      charge: 0.28,
      telegraph: 0.28,
    });
  e.freeze = Number.POSITIVE_INFINITY;
}
if (s === "pickupreach") {
  ((e.time = 24),
    (e.worldDistance = 24 * y),
    (e.act = 1),
    (e.enemies = []),
    (e.pickups = []),
    A(390, -999, "core"),
    A(610, 999, "trident"),
    (e.freeze = Number.POSITIVE_INFINITY));
}
if (s === "powerups-v2" || s === "powerups-busy") {
  if (
    ((e.time = 24),
    (e.worldDistance = 24 * y),
    (e.enemies = []),
    A(280, 210, "shield-cell"),
    A(480, 300, "overdrive"),
    e.pickups.forEach((t, a) => (t.age = 0.25 * a)),
    s === "powerups-busy")
  ) {
    for (let t = 0; t < 8; t++)
      f(t % 2 ? "weaver" : "interceptor", 160 + t * 105, 105 + (t % 4) * 100, {
        pattern: t % 2 ? "weaver" : "sine",
      });
    I(520, 260, "#ff9f55", 80, 1);
  }
  e.freeze = Number.POSITIVE_INFINITY;
}
if (s === "shield-active") {
  ((e.time = 24),
    (e.worldDistance = 24 * y),
    (e.enemies = []),
    ga(e.player, "shield-cell"),
    (e.freeze = Number.POSITIVE_INFINITY));
}
if (s === "weapons-v2") {
  ((e.time = 24),
    (e.worldDistance = 24 * y),
    (e.enemies = []),
    A(280, 210, "trident"),
    A(480, 300, "seeker"),
    A(680, 205, "lance"),
    e.pickups.forEach((pickup, index) => (pickup.age = 0.25 * index)),
    (e.freeze = Number.POSITIVE_INFINITY));
}
if (s === "performancebusy") {
  e.enemies = [];
  for (let t = 0; t < 12; t++)
    f(t % 3 ? "weaver" : "bulwark", 570 + (t % 4) * 90, 95 + (t % 5) * 86, {
      pattern: t % 3 ? "weaver" : "bulwark",
      charge: 0.24,
      telegraph: 0.24,
    });
  for (let t = 0; t < 80; t++)
    e.pbullets.push(
      M({
        x: 250 + (t % 16) * 38,
        y: 90 + (t % 8) * 48,
        vx: 0,
        vy: 0,
        w: 14,
        h: 4,
        kind: "pulse",
      }),
    );
  for (let t = 0; t < 120; t++)
    e.ebullets.push(
      M({
        x: 520 + (t % 20) * 21,
        y: 85 + (t % 9) * 47,
        vx: 0,
        vy: 0,
        r: 5,
        color: "#ff557f",
      }),
    );
  (I(600, 270, "#66f7e8", 120, 1), (e.freeze = Number.POSITIVE_INFINITY));
}
function U(t, a = 1) {
  ((e.progression = {
    ...be(),
    level: t,
    wave: 0,
    levelTime: 20,
    phase: "combat",
    schedule: da(t),
    furthestLevel: t,
  }),
    (e.time = 20),
    (e.worldDistance = 20 * y),
    (e.eventIndex = C.length),
    (e.zone = e.progression.schedule.theme.replaceAll("-", " ").toUpperCase()),
    rt(e.progression.schedule.waves[a - 1]),
    (e.progression.wave = a),
    e.enemies.forEach((r, i) => (r.x = 590 + (i % 4) * 82)),
    (() => {
      for (let i = 0; i < 12; i++)
        separateEnemies(e.enemies, {
          top: generatedCombatBounds.top,
          bottom: generatedCombatBounds.bottom,
          maxPush: 3,
          maxDisplacement: 32,
          useReadableBounds: true,
          useReadableBodies: true,
        });
    })(),
    (e.freeze = Number.POSITIVE_INFINITY));
}
const newEnemyPreviewTypes = new Set([
  "phase-halo",
  "coil-viper",
  "fork-hunter",
  "orbit-razor",
]);
function clearNewEnemyPreviewState() {
  ((e.enemies = []),
    (e.ebullets = []),
    (e.pbullets = []),
    (e.pickups = []),
    (e.hazards = []),
    (e.particles = []),
    (e.objective = null),
    (e.banner = 0),
    (e.bannerText = ""),
    (e.announcement = ve()));
}
function setupNewEnemyPreview(type) {
  clearNewEnemyPreviewState();
  f(type, 690, 270, { pattern: type });
  const enemy = e.enemies[0];
  if (type === "phase-halo")
    Object.assign(enemy, {
      phaseHaloState: "charge",
      phaseHaloTarget: 380,
      telegraph: 0.35,
    });
  else if (type === "coil-viper")
    D({
      x: 490,
      y: 270,
      vx: 0,
      vy: 0,
      r: 8,
      kind: "coil-pulse",
      originY: 270,
      waveAmp: 42,
      waveFreq: 7,
      age: 0.3,
    });
  else if (type === "fork-hunter") {
    Object.assign(enemy, { forkState: "brace", telegraph: 0.35 });
    D({ ...makeForkSlug(enemy, 1), x: 490, y: 270, vx: 0 });
  } else if (type === "orbit-razor")
    D({ ...makeOrbitBlade(enemy, 1), x: 490, y: 270, vx: 0, vy: 0, age: 0.3 });
}
function setupNewEnemyMixPreview() {
  clearNewEnemyPreviewState();
  const types = [...newEnemyPreviewTypes];
  types.forEach((type, index) =>
    f(type, 650 + (index % 2) * 135, 155 + Math.floor(index / 2) * 230, { pattern: type }),
  );
  Object.assign(e.enemies[0], {
    phaseHaloState: "charge",
    phaseHaloTarget: 265,
    telegraph: 0.35,
  });
  Object.assign(e.enemies[2], { forkState: "brace", telegraph: 0.35 });
  D({
    x: 460,
    y: 385,
    vx: 0,
    vy: 0,
    r: 8,
    kind: "coil-pulse",
    originY: 385,
    waveAmp: 42,
    waveFreq: 7,
    age: 0.3,
  });
  D({ ...makeForkSlug(e.enemies[2], 1), x: 490, y: 155, vx: 0 });
  D({ ...makeOrbitBlade(e.enemies[3], 1), x: 490, y: 385, vx: 0, vy: 0, age: 0.3 });
}
const bossPreviewIds = {
  forge: "forge-regent",
  harvester: "fold-harvester",
  relay: "relay-jaw",
  volt: "volt-cantor",
  kiln: "kiln-matriarch",
  briar: "briar-surgeon",
};
if (
  [
    "theme-data-forge",
    "theme-void-archive",
    "theme-frozen-relay",
    "theme-ion-citadel",
    "theme-ember-foundry",
    "theme-overgrown-array",
    "generated2",
    "generated-mid",
    "level5",
    "highlevel",
    "interceptor",
    "splitter",
    "bulwark",
    "weaver",
    "phase-halo",
    "coil-viper",
    "fork-hunter",
    "orbit-razor",
    "new-enemy-mix",
    "item-shield",
    "item-overdrive",
    "item-chainlock",
    "forge1",
    "forge2",
    "forge3",
    "harvester1",
    "harvester2",
    "harvester3",
    "relay1",
    "relay2",
    "relay3",
    "volt1",
    "volt2",
    "volt3",
    "kiln1",
    "kiln2",
    "kiln3",
    "briar1",
    "briar2",
    "briar3",
    "levelclear",
  ].includes(s)
) {
  const t = {
      "theme-data-forge": 2,
      "theme-void-archive": 3,
      "theme-frozen-relay": 4,
      "theme-ion-citadel": 5,
      "theme-ember-foundry": 6,
      "theme-overgrown-array": 7,
    }[s],
    a = t || { level5: 5, highlevel: 25 }[s] || 2;
  (U(a, s === "generated-mid" ? 3 : 1),
    t &&
      ((e.progression.schedule.theme = s.replace("theme-", "")),
      e.progression.schedule.waves.forEach(
        (wave) => (wave.environment = e.progression.schedule.theme),
      )),
    ["interceptor", "splitter", "bulwark", "weaver"].includes(s) &&
      ((e.enemies = []),
      f(s, 690, 270, { pattern: s, charge: 0.35, telegraph: 0.35 })),
    newEnemyPreviewTypes.has(s) && setupNewEnemyPreview(s),
    s === "new-enemy-mix" && setupNewEnemyMixPreview(),
    s?.startsWith("item-") &&
      ((e.enemies = []),
      A(
        610,
        270,
        s
          .replace("item-", "")
          .replace("shield", "shield-cell"),
      )),
    bossPreviewIds[s?.slice(0, -1)] &&
      ((e.enemies = []),
      (e.progression.schedule.boss.id = bossPreviewIds[s.slice(0, -1)]),
      Me(),
      (e.boss.x = 790),
      (e.boss.phase = Number(s.at(-1))),
      (e.boss.hp =
        e.boss.maxHp *
        (e.boss.phase === 1 ? 0.85 : e.boss.phase === 2 ? 0.5 : 0.2)),
      (e.boss.charge = e.boss.telegraph = 0.35)),
    s === "levelclear" &&
      ((e.boss = {
        x: 790,
        y: 270,
        hp: 0,
        maxHp: 500,
        phase: 3,
        defeated: !0,
        id: "forge-regent",
        name: "FORGE REGENT",
        flash: 0,
      }),
      (e.progression.phase = "clear"),
      (e.progression.bossesDefeated = 1),
      (e.status = "level-cleared"),
      (e.score = 48e3),
      (e.bestScore = 52e3),
      (document.querySelector("#end-kicker").textContent = "LEVEL 2 CLEARED"),
      (document.querySelector("#end-title").textContent = "SECTOR BROKEN"),
      (document.querySelector("#end-score").textContent = "SCORE 48,000"),
      (document.querySelector("#end-best").textContent = "BEST 52,000"),
      (document.querySelector("#end-stats").textContent =
        "MAX CHAIN 14 \xB7 BOSSES 1 \xB7 LEVEL 2"),
      document.querySelector("#next-level").classList.remove("hidden"),
      document.querySelector("#end").classList.remove("hidden")));
}
const activeBossPreview =
  (bossPreviewIds[s?.slice(0, -1)] || ["boss", "boss2", "boss3"].includes(s)) &&
  new URLSearchParams(location.search).has("active");
if (activeBossPreview) {
  e.freeze = 0;
  e.player.inv = Number.POSITIVE_INFINITY;
  Object.defineProperty(window, "__moltwingBoss", {
    configurable: true,
    get() {
      return {
        id: e.boss?.id || null,
        phase: e.boss?.phase || null,
        hp: e.boss?.hp || 0,
        x: e.boss ? Number(e.boss.x.toFixed(1)) : null,
        y: e.boss ? Number(e.boss.y.toFixed(1)) : null,
        age: e.boss ? Number(e.boss.age.toFixed(2)) : 0,
        attackEpoch: e.boss?.attackEpoch || 0,
        attack: e.boss?.attackPattern?.attack || null,
        geometry: e.boss?.attackPattern?.geometry || null,
        weakHits: e.boss?.weakHits || 0,
        weakPoint: e.boss
          ? bossWeak(e.boss.id || "exit-warden", e.boss.phase, e.boss.age, e.boss)
          : null,
        telegraph: e.boss ? Number((e.boss.telegraph || 0).toFixed(2)) : 0,
        hostileProjectiles: e.ebullets.length,
        ownedProjectiles: e.boss
          ? e.ebullets.filter((bullet) => bullet.ownerBossId === e.boss.id).length
          : 0,
        player: {
          x: Number(e.player.x.toFixed(1)),
          y: Number(e.player.y.toFixed(1)),
          lives: e.player.lives,
          hp: e.player.hp,
        },
      };
    },
  });
}
if (
  [
    "waveannounce1",
    "waveannounce2",
    "waveannounce3",
    "waveannounce4",
    "waveannounce5",
  ].includes(s)
) {
  const t = Number(s.at(-1));
  U(2, t);
}
if (
  [
    "bossannounce-exit",
    "bossannounce-forge",
    "bossannounce-harvester",
  ].includes(s)
) {
  if (s === "bossannounce-exit")
    ((e.time = 148),
      (e.worldDistance = 148 * y),
      (e.act = 2),
      (e.zone = S[2]),
      (e.eventIndex = C.length),
      R($("exit-warden", "EXIT WARDEN", 1)),
      ne());
  else {
    (U(2, 5), (e.enemies = []));
    const t = s === "bossannounce-forge" ? "forge-regent" : "fold-harvester";
    ((e.progression.schedule.boss.id = t), R($(t, ye[t].name, 2)), Me());
  }
  ((e.announcement.remaining -= 0.24),
    (e.boss.x = 790),
    (e.freeze = Number.POSITIVE_INFINITY));
}
if (
  ["riftmanta", "riftmantacharge", "arclancer", "arclancercharge"].includes(s)
) {
  (U(s.startsWith("rift") ? 2 : 3, 3),
    (e.enemies = []),
    (e.pickups = []),
    (e.objective = null),
    (e.banner = 0),
    (e.bannerText = ""),
    (e.bannerPriority = 0),
    (e.announcement = ve()));
  const t = s.startsWith("rift") ? "rift-manta" : "arc-lancer";
  (f(t, 690, 270, {
    pattern: t,
    charge: s.endsWith("charge") ? 0.3 : 0,
    telegraph: s.endsWith("charge") ? 0.3 : 0,
  }),
    (e.freeze = Number.POSITIVE_INFINITY));
}
if (["damage1", "damage2", "riftpair", "arclancerdash"].includes(s)) {
  (U(s === "riftpair" ? 2 : 3, 3), (e.enemies = []));
  const t = s === "riftpair" ? "rift-manta" : "arc-lancer";
  (f(t, 690, 270, {
    pattern: t,
    damageTier: s === "damage2" ? 2 : s === "damage1" ? 1 : 0,
    hitArcRemaining: s.startsWith("damage") ? 0.09 : 0,
    lancerPhase: s === "arclancerdash" ? "dash" : void 0,
    pendingShots: s === "riftpair" ? 1 : 0,
    pendingShotDelay: 0.11,
  }),
    (e.freeze = Number.POSITIVE_INFINITY));
}
if (["armmount", "gatemount", "archmount", "exitmount"].includes(s)) {
  const t = {
      armmount: [77.5, "robot-arm"],
      gatemount: [91.4, "security-gate"],
      archmount: [123.4, "broken-rings"],
      exitmount: [135.9, "fold-exit"],
    }[s],
    a = ht.find((r) => r.id === t[1]);
  ((e.time = t[0]),
    (e.worldDistance = ta(a.distance, 700, B, pt.landmark)),
    (e.act = a.act),
    (e.zone = S[e.act]),
    (e.freeze = Number.POSITIVE_INFINITY));
}
if (["ceilingreach", "floorreach"].includes(s)) {
  ((e.time = 66), (e.act = 1));
  const t = s === "ceilingreach",
    a = t ? 2 : 0,
    r = He(a),
    i = _e(e.player.x, t ? -999 : 999, r, {
      left: 0,
      right: B,
      top: 68,
      bottom: 472,
    });
  Object.assign(e.player, i);
  const l = Ut(a, e.player),
    o = ea(34, 68, 472);
  (f("orb", 650, t ? o.top : o.bottom, { pattern: "aim" }),
    e.pbullets.push({
      x: 520,
      y: l.y,
      vx: 0,
      vy: 0,
      w: 14,
      h: 4,
      damage: 1,
      pierce: 0,
      kind: "pulse",
    }),
    (e.freeze = Number.POSITIVE_INFINITY));
}
if (
  (s === "criticalwarning" &&
    ((e.player.hp = 1),
    (e.criticalArmed = !1),
    R(Ke()),
    (e.announcement.remaining -= 0.2),
    (e.freeze = Number.POSITIVE_INFINITY)),
  ["pixeldeath", "pixeldeathmid", "pixeldeathfade"].includes(s))
) {
  ((e.player.lives = 0), Ne(true));
  const t = s === "pixeldeath" ? 0.05 : s === "pixeldeathmid" ? 0.55 : 1.05;
  (Ye(e.deathChunks, t),
    (e.deathElapsed = t),
    (e.terminal.remaining = Number.POSITIVE_INFINITY),
    (e.status = "complete"),
    (e.freeze = Number.POSITIVE_INFINITY));
}
let ie = performance.now(),
  O = 0;
function Pe(t) {
  const a = t - Ee;
  if (!document.hidden) observeDisplayFrame(displayCadence, a);
  if (
    ((Ee = t),
    Number.isFinite(a) &&
      a < 250 &&
      ((F[X] = a), (X = (X + 1) % F.length), (W = Math.min(W + 1, F.length))),
    !Ie && W === F.length && wa)
  ) {
    Ie = !0;
    const i = window.__moltwingPerf;
    document.title = `PERF ${i.sampleCount} ${i.median.toFixed(2)} ${i.p95.toFixed(2)} ${i.max.toFixed(2)}`;
  }
  gamepadFrame = gamepadInput.poll();
  if (gamepadFrame.dashPressed && e.started && e.status === "playing" && !e.paused) {
    dashRequested = true;
  }
  if (gamepadFrame.pausePressed && e.started && e.status === "playing") Te();
  if (gamepadFrame.confirmPressed && e.status === "level-cleared") nt();
  if (document.hidden) {
    ((ie = t), (O = 0), requestAnimationFrame(Pe));
    return;
  }
  const r = Math.min(0.08, (t - ie) / 1e3);
  if (
    ((ie = t),
    !e.paused &&
      e.status !== "complete" &&
      e.status !== "gameover" &&
      e.status !== "level-cleared")
  )
    for (O += r; O >= 1 / 60; ) {
      const i = performance.now();
      (Pa(1 / 60),
        (K[Q] = performance.now() - i),
        (Q = (Q + 1) % K.length),
        (Z = Math.min(Z + 1, K.length)),
        (O -= 1 / 60));
    }
  else O = 0;
  if (
    e.started &&
    (T ||
      (!e.paused &&
        e.status !== "complete" &&
        e.status !== "gameover" &&
        e.status !== "level-cleared"))
  ) {
    ke = displayRenderAlpha(O, 1 / 60, displayCadence.hz);
    const i = performance.now();
    ((e.portraitCameraLeft = syncPortraitCamera(xe, e.player)),
      ua(e, ke),
      syncPortraitHud(e, portraitHud),
      (j[J] = performance.now() - i),
      (J = (J + 1) % j.length),
      (ee = Math.min(ee + 1, j.length)),
      (T = !1));
  }
  requestAnimationFrame(Pe);
}
requestAnimationFrame(Pe);
