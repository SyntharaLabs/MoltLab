const q = 1138,
  ee = 540,
  ne = 95,
  te = 205,
  re = 128,
  ae = 335,
  oe = 20958,
  tt = 1.22,
  GENERATED_COMBAT_BOUNDS = Object.freeze({ top: 104, bottom: 404 }),
  GUN_HEAT_PER_SHOT = 0.052,
  GUN_OVERHEAT_RELEASE = 0.28,
  GUN_IDLE_COOL_RATE = 0.55,
  GUN_OVERHEAT_COOL_RATE = 1.1,
  jetHp = Object.freeze({ interceptor: 1, skimmer: 3, rammer: 5, "rift-manta": 5 }),
  jetMove = Object.freeze({ interceptor: 1.2, skimmer: 1.12, rammer: 1.08, "rift-manta": 1.1 });
function authoredRightEdgeX(x, authoredWidth = 960, worldWidth = q) {
  return Number(x) + worldWidth - authoredWidth;
}
function enemyBaseHp(type, fallback) {
  return jetHp[type] ?? fallback;
}
function enemyMoveFactor(type) {
  return jetMove[type] ?? 1;
}
function stampEnemyProjectile(projectile, serial, createdAt) {
  return {
    ...projectile,
    projectileId: serial + 1,
    createdAt: Number.isFinite(projectile.createdAt) ? projectile.createdAt : createdAt,
  };
}
function generatedApproachSpeed(role, currentSpeed, state = {}) {
  if (role === "anchor" || state.telegraphing || state.retreating || currentSpeed > 0)
    return currentSpeed;
  const floor = {
    pressure: 155,
    flanker: 145,
    striker: 150,
    controller: 105,
    raider: 150,
  }[role];
  return floor ? -Math.max(floor, Math.abs(currentSpeed)) : currentSpeed;
}
function surfaceAttackLane(edge, age, playerY, bounds = GENERATED_COMBAT_BOUNDS, readableH = 0) {
  const half = Math.max(0, readableH) / 2,
    top = Number(bounds?.top) || 0,
    bottom = Number(bounds?.bottom) || ee,
    ceiling = edge === "ceiling",
    start = ceiling ? top + half + 8 : bottom - half - 8,
    target = u(playerY + (ceiling ? -58 : 58), top + half + 8, bottom - half - 8),
    progress = u((Number(age) || 0) / 1.35, 0, 1),
    eased = progress * progress * (3 - 2 * progress);
  return start + (target - start) * eased;
}
function reenterGeneratedEnemyInPlace(enemy, left = -100, right = 1000, bounds = GENERATED_COMBAT_BOUNDS) {
  if (!enemy || enemy.x > left || !(enemy.reentryPasses > 0)) return false;
  const top = Number(bounds?.top) || 0,
    bottom = Number(bounds?.bottom) || ee,
    mirroredLane = u(top + bottom - (Number(enemy.base) || (top + bottom) / 2), top, bottom);
  enemy.reentryPasses -= 1;
  enemy.reentries = (Number(enemy.reentries) || 0) + 1;
  enemy.x = right + (Number(enemy.entryOffset) || 0) * 72;
  enemy.y = mirroredLane;
  enemy.base = mirroredLane;
  enemy.age = 0;
  enemy.shot = Math.max(Number(enemy.shot) || 0, 0.72 + (Number(enemy.entryOffset) || 0) * 0.08);
  return true;
}
function createGunHeatState() {
  return { heat: 0, overheated: false };
}
function gunCanFire(state) {
  return state?.overheated !== true;
}
function registerGunShotInPlace(state) {
  if (!state || state.overheated) return false;
  state.heat = u((Number(state.heat) || 0) + GUN_HEAT_PER_SHOT, 0, 1);
  if (state.heat >= 1) state.overheated = true;
  return true;
}
function advanceGunHeatInPlace(state, dt, firing) {
  if (!state) return state;
  const step = Math.max(0, Number(dt) || 0);
  if (state.overheated) {
    state.heat = Math.max(0, (Number(state.heat) || 0) - step * GUN_OVERHEAT_COOL_RATE);
    if (state.heat <= GUN_OVERHEAT_RELEASE) state.overheated = false;
  } else if (!firing) {
    state.heat = Math.max(0, (Number(state.heat) || 0) - step * GUN_IDLE_COOL_RATE);
  }
  return state;
}
function resetEnemyBodyOffsetInPlace(enemy) {
  if (!enemy) return enemy;
  const dx = Number.isFinite(enemy.bodyOffsetX) ? enemy.bodyOffsetX : 0,
    dy = Number.isFinite(enemy.bodyOffsetY) ? enemy.bodyOffsetY : 0;
  if (Number.isFinite(enemy.x)) enemy.x -= dx;
  if (Number.isFinite(enemy.y)) enemy.y -= dy;
  enemy.bodyOffsetX = 0;
  enemy.bodyOffsetY = 0;
  return enemy;
}
function separateEnemyBodiesInPlace(
  enemies,
  {
    top = 0,
    bottom = ee,
    maxPush = 4,
    maxDisplacement = 12,
    useReadableBounds = false,
    useReadableBodies = false,
  } = {},
) {
  if (!Array.isArray(enemies) || enemies.length < 2) return 0;
  const cap = Math.max(0, Number(maxPush) || 0),
    leash = Math.max(cap, Number(maxDisplacement) || 0);
  let resolved = 0;
  const anchored = (enemy) =>
    enemy?.surface === "floor" ||
    enemy?.surface === "ceiling" ||
    enemy?.type === "turret" ||
    enemy?.type === "warden-anchor";
  const ghost = (enemy) =>
    (enemy?.type === "arc-lancer" && enemy.lancerPhase === "dash") ||
    (enemy?.type === "x1x-leech" &&
      (enemy.carryingCore || enemy.leechTarget || enemy.escaped)) ||
    (enemy?.pattern === "ram" && enemy.age >= 1.2);
  const finiteBody = (enemy) =>
    enemy &&
    enemy.hp > 0 &&
    enemy.collisionBody !== false &&
    !ghost(enemy) &&
    enemy.x > -50 &&
    enemy.x < q + 50 &&
    [enemy.x, enemy.y, enemy.w, enemy.h].every(Number.isFinite);
  const shift = (enemy, axis, delta) => {
    if (!delta) return 0;
    const offsetKey = axis === "x" ? "bodyOffsetX" : "bodyOffsetY",
      current = Number.isFinite(enemy[offsetKey]) ? enemy[offsetKey] : 0,
      axisLeash = leash / Math.SQRT2,
      available = Math.max(0, axisLeash - Math.abs(current)),
      limited = Math.sign(delta) * Math.min(Math.abs(delta), available);
    if (!limited) return 0;
    if (axis === "x") {
      enemy.x += limited;
      enemy[offsetKey] = current + limited;
      return limited;
    }
    const boundHeight = useReadableBounds
        ? Math.max(enemy.h, Number(enemy.readableH) || 0)
        : enemy.h,
      half = Math.max(4, boundHeight * 0.5),
      next = u(enemy.y + limited, top + half, bottom - half),
      applied = next - enemy.y;
    enemy.y = next;
    enemy[offsetKey] = current + applied;
    return applied;
  };
  for (let i = 0; i < enemies.length - 1; i++) {
    const a = enemies[i];
    if (!finiteBody(a)) continue;
    for (let j = i + 1; j < enemies.length; j++) {
      const b = enemies[j];
      if (!finiteBody(b)) continue;
      const aFixed = anchored(a),
        bFixed = anchored(b);
      if (aFixed && bFixed) continue;
      const bodyScale = useReadableBodies ? 0.5 : 0.34,
        halfAx = Math.max(6, (useReadableBodies ? a.readableW || a.w : a.w) * bodyScale),
        halfAy = Math.max(6, (useReadableBodies ? a.readableH || a.h : a.h) * bodyScale),
        halfBx = Math.max(6, (useReadableBodies ? b.readableW || b.w : b.w) * bodyScale),
        halfBy = Math.max(6, (useReadableBodies ? b.readableH || b.h : b.h) * bodyScale),
        dx = b.x - a.x,
        dy = b.y - a.y,
        overlapX = halfAx + halfBx - Math.abs(dx),
        overlapY = halfAy + halfBy - Math.abs(dy);
      if (overlapX <= 1 || overlapY <= 1) continue;
      const vertical = overlapY <= overlapX * 1.35,
        overlap = vertical ? overlapY - 1 : overlapX - 1,
        push = Math.min(cap, overlap / (aFixed || bFixed ? 1 : 2));
      if (push <= 0) continue;
      const direction = vertical
        ? dy === 0
          ? (i + j) % 2
            ? 1
            : -1
          : Math.sign(dy)
        : dx === 0
          ? (i + j) % 2
            ? 1
            : -1
          : Math.sign(dx);
      const movedA = aFixed ? 0 : shift(a, vertical ? "y" : "x", -direction * push),
        movedB = bFixed ? 0 : shift(b, vertical ? "y" : "x", direction * push);
      if (movedA || movedB) resolved++;
    }
  }
  return resolved;
}
function advanceWingCohesionInPlace(
  enemies,
  dt,
  bounds = GENERATED_COMBAT_BOUNDS,
  options = {},
) {
  if (!Array.isArray(enemies) || enemies.length < 2 || !Number.isFinite(dt) || dt <= 0)
    return enemies;
  const groups = new Map(),
    top = Number.isFinite(bounds?.top) ? bounds.top : GENERATED_COMBAT_BOUNDS.top,
    bottom = Number.isFinite(bounds?.bottom) ? bounds.bottom : GENERATED_COMBAT_BOUNDS.bottom,
    gain = Math.max(0.1, Number(options.gain) || 4.2),
    maxXSpeed = Math.max(1, Number(options.maxXSpeed) || 168),
    maxYSpeed = Math.max(1, Number(options.maxYSpeed) || 138),
    blend = Math.min(1, gain * dt);
  for (const enemy of enemies) {
    if (
      !enemy ||
      typeof enemy.wingId !== "string" ||
      !enemy.wingId ||
      !Number.isFinite(enemy.x) ||
      !Number.isFinite(enemy.y)
    )
      continue;
    const group = groups.get(enemy.wingId) || [];
    group.push(enemy);
    groups.set(enemy.wingId, group);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => (Number(a.wingSlot) || 0) - (Number(b.wingSlot) || 0));
    const anchor = group[0],
      anchorOffsetX = Number(anchor.wingOffsetX) || 0,
      anchorOffsetY = Number(anchor.wingOffsetY) || 0;
    for (let index = 1; index < group.length; index++) {
      const enemy = group[index],
        desiredX = anchor.x + (Number(enemy.wingOffsetX) || 0) - anchorOffsetX,
        desiredY = anchor.y + (Number(enemy.wingOffsetY) || 0) - anchorOffsetY,
        dx = u((desiredX - enemy.x) * blend, -maxXSpeed * dt, maxXSpeed * dt),
        dy = u((desiredY - enemy.y) * blend, -maxYSpeed * dt, maxYSpeed * dt),
        half = Math.max(4, (Number(enemy.h) || 8) * 0.5);
      enemy.x += dx;
      enemy.y = u(enemy.y + dy, top + half, bottom - half);
      enemy.wingCorrectionX = dx;
      enemy.wingCorrectionY = dy;
    }
  }
  return enemies;
}
function ie(e, n, t) {
  return Number.isFinite(e) ? e + (n - e) * u(t, 0, 1) : n;
}
function x(e) {
  return (e && ((e.px = e.x), (e.py = e.y)), e);
}
function ce(e) {
  ((e.pWorldDistance = e.worldDistance), x(e.player), x(e.boss));
  for (const n of [
    "enemies",
    "pbullets",
    "ebullets",
    "pickups",
    "hazards",
    "particles",
    "movementTrails",
  ])
    for (const t of e[n] || []) x(t);
  return e;
}
function ue(e, n, t) {
  return !!n && !!t && (e.boostEnergy || 0) > 1e-6
    ? e.boostLatch
      ? !1
      : ((e.boostLatch = !0), (e.boostKick = 0.2), (e.boostAudioCue = !0), !0)
    : (n || (e.boostLatch = !1), (e.boostAudioCue = !1), !1);
}
function se(e) {
  return (
    e && ((e.boostKick = 0), (e.boostLatch = !1), (e.boostAudioCue = !1)),
    e
  );
}
const l = { far: 0.05, landmark: 0.78, rail: 1 },
  m = [
    { id: "spread", name: "SPREAD", short: "3-WAY PULSE", cost: 4 },
    { id: "missile", name: "MISSILES", short: "HOMING MISSILES", cost: 7 },
    { id: "laser", name: "LASER", short: "PIERCING BEAM", cost: 10 },
  ],
  f = [0, 33, 68, 95],
  le = ["CONTAINMENT BREAK", "SECURITY RUN", "FOLD BREACH"],
  g = [
    [4, "scouts"],
    [11, "chevron"],
    [18, "weave"],
    [26, "turretGate"],
    [35, "supply"],
    [42, "minefield"],
    [52, "actSecurity"],
    [57, "crossfire"],
    [66, "ramPair"],
    [74, "repair"],
    [81, "trenchGate"],
    [90, "hunterWing"],
    [99, "elite"],
    [108, "actBreach"],
    [113, "relief"],
    [120, "pincer"],
    [128, "gauntlet"],
    [137, "repair"],
    [143, "preboss"],
    [148, "bossWarning"],
    [150, "boss"],
  ].map(([e, n]) => ({ time: Number(((e * 95) / 150).toFixed(2)), id: n })),
  w = {
    turretGate: [
      { type: "orb", x: 1040, y: 92, pattern: "sentinel", surface: "air" },
      { type: "turret", x: 1100, y: 458, pattern: "turret", surface: "floor" },
    ],
    crossfire: [
      { type: "orb", x: 1020, y: 95, pattern: "sentinel", surface: "air" },
      { type: "turret", x: 1020, y: 445, pattern: "turret", surface: "floor" },
    ],
    gauntlet: [
      { type: "turret", x: 1160, y: 450, pattern: "turret", surface: "floor" },
    ],
  };
function fe(e) {
  return w[e === "crossfireHard" ? "crossfire" : e] || [];
}
function he(e) {
  return (
    e.type !== "turret" ||
    (e.surface === "floor" && e.y >= 420 && e.orientation !== "inverted")
  );
}
const N = [
    { x: 356, y: 127 },
    { x: 405, y: 126 },
    { x: 349, y: 128 },
    { x: 360, y: 127 },
  ],
  h = [
    { x: 453, y: 200 },
    { x: 505, y: 201 },
    { x: 452, y: 218 },
    { x: 454, y: 205 },
  ],
  v = [
    { x: 400, y: 225 },
    { x: 449, y: 226 },
    { x: 398, y: 238 },
    { x: 420, y: 226 },
  ],
  M = [
    { x: 101, y: 170 },
    { x: 151, y: 170 },
    { x: 99, y: 178 },
    { x: 112, y: 171 },
  ];
function de({ time: e = 0, verticalIntentTime: n = 0, vy: t = 0 } = {}) {
  return n >= 0.08 && Math.abs(t) >= 70 ? 2 : Math.floor(e * 5) % 2;
}
function k(e, n = 190) {
  const t = n / 537,
    r = N[e];
  return { dx: 40 - r.x * t, dy: -r.y * t, width: n, height: 272 * t };
}
function E(e, n, t = { x: 0, y: 0 }) {
  const r = k(e),
    a = r.width / 537;
  return { x: t.x + r.dx + n.x * a, y: t.y + r.dy + n.y * a };
}
function S(e, n) {
  return E(e, h[e] || h[0], n);
}
function me(e, n) {
  return E(e, M[e] || M[0], n);
}
function xe(e, n, t = "pulse") {
  return E(n, t === "missile" ? v[n] || v[0] : h[n] || h[0], e);
}
function ge(e) {
  switch (e) {
    case "ShiftLeft":
      return "boost";
    case "ShiftRight":
    case "KeyX":
      return "missile";
    case "Space":
    case "KeyZ":
      return "fire";
    default:
      return null;
  }
}
function pe(e, n, t) {
  return n?.[t]
    ? !0
    : t === "boost"
      ? !!e?.ShiftLeft
      : t === "missile"
        ? !!(e?.ShiftRight || e?.KeyX)
        : t === "fire"
          ? !!(e?.Space || e?.KeyZ)
          : !1;
}
const C = 0.45,
  P = 0.3,
  p = 0.52,
  R = 1.6;
function ye() {
  return { boostEnergy: 1, boosting: !1, boostCooldown: 0, boostFlash: 0 };
}
function A(e, n, t, r) {
  if (!e || !Number.isFinite(n) || n <= 0) return e;
  const a = Math.max(0, n),
    o = u(Number(e.boostEnergy) || 0, 0, 1),
    i = !!t && !!r && o > 1e-6;
  return (
    (e.boosting = i),
    i
      ? ((e.boostEnergy = u(o - C * a, 0, 1)),
        (e.boostCooldown = p),
        (e.boostFlash = u((Number(e.boostFlash) || 0) + a * 5, 0, 1)),
        e.boostEnergy <= 1e-6 && ((e.boostEnergy = 0), (e.boosting = !1)))
      : ((e.boostCooldown = u((Number(e.boostCooldown) || 0) - a, 0, p)),
        (e.boostFlash = u((Number(e.boostFlash) || 0) - a * 3, 0, 1)),
        (e.boostEnergy = e.boostCooldown === 0 ? u(o + P * a, 0, 1) : o)),
    e
  );
}
function be(e, n, t, r) {
  const a = {
    boostEnergy: u(Number(e?.boostEnergy) || 0, 0, 1),
    boosting: !!e?.boosting,
    boostCooldown: u(Number(e?.boostCooldown) || 0, 0, p),
    boostFlash: u(Number(e?.boostFlash) || 0, 0, 1),
  };
  return A(a, n, t, r);
}
function ve(e) {
  return e?.boosting ? R : 1;
}
function Jn(e, n, t, r = ae, a = "x") {
  const o = Number.isFinite(e) ? e : 0,
    i = Number.isFinite(n) ? n : 0,
    c = Math.hypot(o, i),
    s = c > 0.08 ? o / c : t ? 1 : 0,
    d = c > 0.08 ? i / c : 0,
    J = Math.max(0, Number.isFinite(r) ? r : ae) * (t ? R : 1);
  return (a === "y" ? d : s) * J;
}
function Me(e, n, t, r, a = !1) {
  if (!e || !Number.isFinite(n) || n <= 0 || !r) return 0;
  const o = a ? (t ? 30 : 20) : t ? 60 : 30,
    i = u(Number(e.trailClock) || 0, 0, 1) + n * o,
    c = Math.floor(i + 1e-9);
  return ((e.trailClock = i - c), c);
}
function ke(e, n, t, r, a, o, i = 72) {
  if (!e || !t || !r || typeof o != "function") return e;
  for (let c = 0; c < n && e.length < i; c++) {
    const s = (o() - 0.5) * (a ? 9 : 6),
      d = (a ? 0.7 : 0.5) + o() * (a ? 0.16 : 0.1),
      J = Math.hypot(r.vx, r.vy),
      Q = 44 + Math.min(100, J * 0.22) + o() * 14;
    e.push({
      x: t.x - c * 1.35,
      y: t.y + s,
      vx: -Q - Math.max(0, r.vx) * 0.1,
      vy: -r.vy * 0.09 + (o() - 0.5) * (a ? 14 : 9),
      life: d,
      maxLife: d,
      s: a ? 5 : 4,
      diffuse: a ? 8 : 6,
      color: o() > 0.62 ? "#9078ef" : o() > 0.28 ? "#58dff1" : "#657ee8",
      kind: "movement-trail",
    });
  }
  return e;
}
function Qn(e, n, t, r, a = 72, o = 12) {
  if (!e || !n || typeof r != "function") return 0;
  const i = Math.min(Math.max(0, o | 0), Math.max(0, a - e.length));
  for (let c = 0; c < i; c++) {
    const s = 0.28 + r() * 0.16,
      d = 118 + r() * 72;
    e.push({
      x: n.x - r() * 3,
      y: n.y + (r() - 0.5) * 8,
      vx: -d - Math.max(0, Number(t?.vx) || 0) * 0.12,
      vy: -(Number(t?.vy) || 0) * 0.08 + (r() - 0.5) * 36,
      life: s,
      maxLife: s,
      s: 4 + r() * 2,
      diffuse: 18,
      color: r() > 0.45 ? "#8ff7ed" : "#b78cff",
      kind: "boost-poof",
    });
  }
  return i;
}
function Ee(e, n) {
  const t = Number.isFinite(n) ? Math.max(0, n) : 0,
    r = Math.exp(-2.1 * t);
  for (const a of e)
    ((a.x += a.vx * t),
      (a.y += a.vy * t),
      (a.vx *= r),
      (a.vy *= r),
      (a.s += a.diffuse * t),
      (a.life -= t));
  return (
    y(
      e,
      (a) =>
        a.life > 0 &&
        Number.isFinite(a.x) &&
        Number.isFinite(a.y) &&
        Number.isFinite(a.vx) &&
        Number.isFinite(a.vy),
    ),
    e
  );
}
function Se(e) {
  return () => {
    ((e |= 0), (e = (e + 1831565813) | 0));
    let n = Math.imul(e ^ (e >>> 15), 1 | e);
    return (
      (n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n),
      ((n ^ (n >>> 14)) >>> 0) / 4294967296
    );
  };
}
function u(e, n, t) {
  return Math.max(n, Math.min(t, e));
}
function we(e, n, t = 0) {
  return (
    Math.abs(e.x - n.x) < (e.w + n.w) / 2 - t &&
    Math.abs(e.y - n.y) < (e.h + n.h) / 2 - t
  );
}
function Ne(e, n = q) {
  const t = e.readableW || e.w;
  return e.x - t / 2 >= 0 && e.x + t / 2 <= n;
}
const T = {
    dart: [104, 48],
    orb: [72, 72],
    turret: [104, 78],
    mine: [76, 76],
    rammer: [104, 48],
    skimmer: [110, 56],
    elite: [172, 92],
    interceptor: [108, 52],
    splitter: [116, 70],
    bulwark: [132, 82],
    weaver: [112, 64],
    "rift-manta": [144, 142],
    "arc-lancer": [138, 63],
    "null-sower": [148, 106],
    "warden-anchor": [104, 148],
    "x1x-leech": [126, 72],
    "phase-halo": [120, 120],
    "coil-viper": [148, 98],
    "fork-hunter": [152, 92],
    "orbit-razor": [112, 112],
  },
  Ce = {
    orb: [
      [-34, 0],
      [-34, 1],
    ],
    skimmer: [
      [-52, 7],
      [-52, 8],
    ],
    turret: [
      [-51, -9],
      [-51, -8],
    ],
    elite: [
      [-82, 15],
      [-82, 16],
    ],
    interceptor: [
      [-50, 5],
      [-50, 6],
    ],
    splitter: [
      [-52, 0],
      [-52, 1],
    ],
    bulwark: [
      [-60, 4],
      [-60, 5],
    ],
    weaver: [
      [-52, 7],
      [-52, 8],
    ],
    "rift-manta": [
      [-61, -13],
      [-61, 13],
    ],
    "arc-lancer": [
      [-65, 0],
      [-65, 1],
    ],
    "null-sower": [
      [-54, 0],
      [-58, 0],
    ],
    "warden-anchor": [
      [-45, 0],
      [-50, 0],
    ],
    "x1x-leech": [
      [-58, 0],
      [-58, 0],
    ],
    "phase-halo": [
      [-49, -10],
      [-49, 10],
    ],
    "coil-viper": [
      [-64, -8],
      [-64, 8],
    ],
    "fork-hunter": [
      [-70, 0],
      [-70, 0],
    ],
    "orbit-razor": [
      [-45, 0],
      [-45, 0],
    ],
  };
function Pe(e, n = Math.floor((e.age || 0) * 4) % 2) {
  const t = Ce[e.type] || [[-(T[e.type]?.[0] || e.w) / 2, 0]],
    r = t[n % t.length];
  return { x: e.x + r[0], y: e.y + r[1] };
}
const Re = {
  dart: { charge: 0.3, cooldown: 1.9, count: 1 },
  sine: { charge: 0.3, cooldown: 1.9, count: 1 },
  aim: { charge: 0.32, cooldown: 1.9, count: 1 },
  sentinel: { charge: 0.35, cooldown: 1.7, count: 1 },
  turret: { charge: 0.35, cooldown: 1.7, count: 1 },
  skim: { charge: 0.27, cooldown: 1.7, count: 1 },
  elite: { charge: 0.46, cooldown: 1.6, count: 3 },
  interceptor: { charge: 0.4, cooldown: 2.1, count: 1 },
  splitter: { charge: 0.42, cooldown: 2.35, count: 1 },
  bulwark: { charge: 0.5, cooldown: 2.5, count: 1 },
  weaver: { charge: 0.44, cooldown: 2.2, count: 2 },
  "rift-manta": { charge: 0.52, cooldown: 2.65, count: 2 },
  "arc-lancer": { charge: 0.48, cooldown: 3, count: 1 },
  "null-sower": { charge: 0.62, cooldown: 2.8, count: 1 },
};
function Ae(e, n, t, r = !0, a = !0, factor = 1) {
  const o = Re[n];
  if (!o) return { ...e, began: !1, release: !1, cancelled: !1, count: 0 };
  let i = e.shot - t,
    c = e.charge || 0;
  return !r || !a
    ? { shot: i, charge: 0, began: !1, release: !1, cancelled: c > 0, count: 0 }
    : c > 0
      ? ((c -= t),
        c <= 0
          ? {
              shot: o.cooldown * u(factor, 0.62, 2.05),
              charge: 0,
              began: !1,
              release: !0,
              cancelled: !1,
              count: o.count,
            }
          : {
              shot: i,
              charge: c,
              began: !1,
              release: !1,
              cancelled: !1,
              count: 0,
            })
      : i <= 0
        ? {
            shot: i,
            charge: o.charge,
            began: !0,
            release: !1,
            cancelled: !1,
            count: 0,
          }
        : {
            shot: i,
            charge: c,
            began: !1,
            release: !1,
            cancelled: !1,
            count: 0,
          };
}
const Te = {
    1: { charge: 0.55, cooldown: 1.8, count: 6 },
    2: { charge: 0.38, cooldown: 1.4, count: 7 },
    3: { charge: 0.44, cooldown: 1.25, count: 14 },
  },
  De = { 1: { x: -150, y: 0 }, 2: { x: -148, y: -26 }, 3: { x: -145, y: 38 } };
function Ie(e, n = e.phase) {
  const t = De[n];
  return { x: e.x + t.x, y: e.y + t.y };
}
function Oe(e, n, t, r = !0) {
  const a = Te[n],
    o = e.charge || 0;
  if (!r)
    return {
      shot: e.shot,
      charge: 0,
      began: !1,
      release: !1,
      cancelled: o > 0,
      count: 0,
    };
  const i = e.shot - t;
  if (o > 0) {
    const c = o - t;
    return c <= 0
      ? {
          shot: a.cooldown,
          charge: 0,
          began: !1,
          release: !0,
          cancelled: !1,
          count: a.count,
        }
      : { shot: i, charge: c, began: !1, release: !1, cancelled: !1, count: 0 };
  }
  return i <= 0
    ? {
        shot: i,
        charge: a.charge,
        began: !0,
        release: !1,
        cancelled: !1,
        count: 0,
      }
    : { shot: i, charge: 0, began: !1, release: !1, cancelled: !1, count: 0 };
}
function Fe(e, n) {
  let t = null,
    r = 1 / 0;
  for (const a of n)
    if (a && a.hp !== 0 && a.x > e.x + 8 && a.x <= q) {
      const o = (a.x - e.x) ** 2 + (a.y - e.y) ** 2;
      o < r && ((t = a), (r = o));
    }
  return t;
}
function _e(e, n, t) {
  let r = null,
    a = 1 / 0;
  for (const o of n) {
    if (!o || o.hp === 0 || o.x <= e.x + 8 || o.x > q) continue;
    const i = (o.x - e.x) ** 2 + (o.y - e.y) ** 2;
    i < a && ((r = o), (a = i));
  }
  return (
    t &&
      !t.defeated &&
      t.hp !== 0 &&
      t.x > e.x + 8 &&
      t.x <= q &&
      (t.x - e.x) ** 2 + (t.y - e.y) ** 2 < a &&
      (r = t),
    r
  );
}
function We(e, n, t, r = 330, a = 2.8) {
  if (!n) return { vx: e.vx, vy: e.vy };
  const o = Math.atan2(e.vy, e.vx),
    i = Math.atan2(n.y - e.y, n.x - e.x),
    c = Math.atan2(Math.sin(i - o), Math.cos(i - o)),
    s = o + u(c, -a * Math.max(0, t), a * Math.max(0, t));
  return { vx: Math.cos(s) * r, vy: Math.sin(s) * r };
}
function Le(e) {
  return Number.isFinite(e.vx) &&
    Number.isFinite(e.vy) &&
    Math.hypot(e.vx, e.vy) > 0
    ? Math.atan2(e.vy, e.vx)
    : 0;
}
function Be(e, n, t = 0.025) {
  const r = (e.trailClock || 0) + Math.max(0, n);
  return r >= t ? { emit: !0, trailClock: r % t } : { emit: !1, trailClock: r };
}
function He(e, n = 24) {
  return e < n;
}
function Ke(e, n) {
  return Number.isFinite(e) && Number.isFinite(n) && e < n;
}
function Ue(e, n) {
  const t = Math.max(0, n);
  return {
    ...e,
    x: e.x + e.vx * t,
    y: e.y + e.vy * t,
    vx: e.vx * 0.975,
    vy: e.vy * 0.975,
    life: e.life - t,
  };
}
function y(e, n) {
  let t = 0;
  for (let r = 0; r < e.length; r++) {
    const a = e[r];
    n(a) && (e[t++] = a);
  }
  return ((e.length = t), t);
}
function createDashImpactParts(target, start, end, random = Math.random, count = 8) {
  const dx = (end?.x || 0) - (start?.x || 0),
    dy = (end?.y || 0) - (start?.y || 0),
    length = Math.hypot(dx, dy) || 1,
    ux = dx / length,
    uy = dy / length,
    nx = -uy,
    ny = ux,
    total = u(Math.floor(Number(count) || 0), 0, 12),
    parts = [],
    colors = ["#ffd05b", "#d8e0e7", "#657383", "#fff39a"];
  for (let index = 0; index < total; index++) {
    const forward = 95 + random() * 155,
      sideways = (random() - 0.5) * 190,
      life = 0.55 + random() * 0.45;
    parts.push({
      x: Number(target?.x) || 0,
      y: Number(target?.y) || 0,
      vx: ux * forward + nx * sideways,
      vy: uy * forward + ny * sideways,
      life,
      maxLife: life,
      s: 3 + random() * 4,
      angle: random() * Math.PI * 2,
      spin: (random() - 0.5) * 18,
      color: colors[index % colors.length],
      part: ["plate", "rod", "gear"][index % 3],
      kind: "machine-part",
    });
  }
  return parts;
}
function Ye(e, n) {
  const t = Math.max(0, n);
  for (const r of e)
    ((r.x += r.vx * t),
      (r.y += r.vy * t),
      (r.vx *= 0.975),
      (r.vy *= 0.975),
      Number.isFinite(r.spin) && (r.angle = (Number(r.angle) || 0) + r.spin * t),
      (r.life -= t));
  return (
    y(
      e,
      (r) =>
        r.life > 0 &&
        Number.isFinite(r.x) &&
        Number.isFinite(r.y) &&
        Number.isFinite(r.vx) &&
        Number.isFinite(r.vy),
    ),
    e
  );
}
function Ge(e) {
  return e === "missile" ? "boom" : "impact";
}
function Ve(e, n, t = g) {
  return t.filter((r) => r.time > e && r.time <= n);
}
function Ze(e, n = 420) {
  const t = e / n;
  return t > 0.68 ? 1 : t > 0.34 ? 2 : 3;
}
function ze(e, n, t = 1, r = 0) {
  const a = e !== t;
  return { changed: a, shot: a ? Math.max(0.8, n) : n, charge: a ? 0 : r };
}
function Xe(e, n) {
  return !e || e.defeated || e.hp <= 0 || !(n > 0)
    ? { hit: !1, defeated: !1 }
    : ((e.hp = Math.max(0, e.hp - n)),
      e.hp === 0
        ? ((e.defeated = !0), { hit: !0, defeated: !0 })
        : { hit: !0, defeated: !1 });
}
function bossHitScore(damage, previousPhase, nextPhase) {
  const amount = Math.max(0, Number(damage) || 0);
  if (amount === 0) return 0;
  return Math.round(amount * 12) + (nextPhase > previousPhase ? 1500 : 0);
}
function $e(e, n) {
  return {
    kind: e,
    generation: n,
    remaining: e === "victory" ? 2.2 : 1.34,
    finished: !1,
  };
}
function je(e, n, t) {
  if (!e || e.generation !== t) return { state: e, cancelled: !0, finish: !1 };
  if (e.finished) return { state: e, cancelled: !1, finish: !1 };
  const r = e.remaining - Math.max(0, n),
    a = r <= 1e-9 ? 0 : r,
    o = a === 0;
  return {
    state: { ...e, remaining: a, finished: o },
    cancelled: !1,
    finish: o,
  };
}
function terminalFinishAction(kind) {
  return kind === "life-lost" ? "respawn" : kind === "victory" ? "victory" : "gameover";
}
function D(e) {
  return e.inv <= 0 && e.alive !== !1;
}
function Je(e, n = 1) {
  return D(e) ? ((e.hp = Math.max(0, e.hp - n)), (e.inv = 1.65), !0) : !1;
}
function Qe(e) {
  return m.find((n) => !e.upgrades.includes(n.id) && e.shards >= n.cost);
}
function qe(e, n) {
  const t = m.find((r) => r.id === n);
  return !t || e.upgrades.includes(n) || e.shards < t.cost
    ? !1
    : ((e.shards -= t.cost),
      e.upgrades.push(n),
      (e.hp = Math.min(e.maxHp, e.hp + 1)),
      !0);
}
function collectWeaponProgressInPlace(player, amount, level = Number.POSITIVE_INFINITY) {
  const added = Math.max(0, Math.floor(Number(amount) || 0)),
    installed = [];
  player.shards = Math.max(0, Math.floor(Number(player.shards) || 0)) + added;
  let upgrade = I(player, level);
  while (upgrade && player.shards >= upgrade.cost) {
    if (!qe(player, upgrade.id)) break;
    installed.push(upgrade.id);
    upgrade = I(player, level);
  }
  return {
    added,
    installed,
    next: upgrade
      ? { id: upgrade.id, name: upgrade.name, progress: player.shards, cost: upgrade.cost }
      : null,
  };
}
function weaponDisplayName(type) {
  return (
    {
      spread: "SPREAD",
      trident: "SPREAD",
      missile: "MISSILES",
      seeker: "MISSILES",
      laser: "LASER",
      lance: "LASER",
    }[type] || String(type || "").toUpperCase()
  );
}
function playerArsenalStatus(player) {
  const upgrades = Array.isArray(player?.upgrades) ? player.upgrades : [],
    permanentPrimary = upgrades.includes("laser")
      ? "LASER"
      : upgrades.includes("spread")
        ? "SPREAD"
        : "PULSE",
    temporaryPrimary =
      Number(player?.weaponBoostTime) > 0 && player?.weaponBoost === "laser"
        ? "LASER"
        : Number(player?.weaponBoostTime) > 0 && player?.weaponBoost === "spread"
          ? "SPREAD"
          : null,
    boosted = temporaryPrimary !== null,
    owned = ["PULSE"],
    missileOwned = upgrades.includes("missile"),
    missileAmmo = Math.max(0, Math.floor(Number(player?.missileAmmo) || 0));
  upgrades.includes("spread") && owned.push("SPREAD");
  upgrades.includes("laser") && owned.push("LASER");
  return {
    primary: `${temporaryPrimary || permanentPrimary}${boosted ? " +" : ""}`,
    owned,
    missiles: missileOwned && missileAmmo > 0,
    missileOwned,
    missileAmmo,
    boosted,
  };
}
function pickupRenderHeight(type) {
  return { trident: 54, seeker: 52, "missile-ammo": 52, lance: 34 }[type] || 62;
}
const MISSILE_AMMO_PICKUP = 20,
  MISSILE_AMMO_CAP = 40;
function grantMissileAmmoInPlace(player, amount = MISSILE_AMMO_PICKUP) {
  const before = Math.max(0, Math.floor(Number(player?.missileAmmo) || 0)),
    after = Math.min(MISSILE_AMMO_CAP, before + Math.max(0, Math.floor(Number(amount) || 0)));
  if (player) player.missileAmmo = after;
  return after - before;
}
function consumeMissileAmmoInPlace(player, requested) {
  const before = Math.max(0, Math.floor(Number(player?.missileAmmo) || 0)),
    spent = Math.min(before, Math.max(0, Math.floor(Number(requested) || 0)));
  if (player) player.missileAmmo = before - spent;
  return spent;
}
function missileAmmoDropForLevelKill(levelKills, player, dropsThisLevel) {
  if (!player?.upgrades?.includes("missile")) return null;
  const kills = Math.max(0, Math.floor(Number(levelKills) || 0)),
    drops = Math.max(0, Math.floor(Number(dropsThisLevel) || 0)),
    ammo = Math.max(0, Math.floor(Number(player.missileAmmo) || 0));
  if (drops === 0 && kills === 24)
    return { type: "missile-ammo", amount: MISSILE_AMMO_PICKUP, label: "MISSILES +20" };
  if (drops === 1 && kills >= 54 && ammo <= 5)
    return { type: "missile-ammo", amount: MISSILE_AMMO_PICKUP, label: "MISSILES +20" };
  return null;
}
function missileControlPrompt(player) {
  return player?.upgrades?.includes("missile") && !player.missileTutorialDone
    ? "MISSILES READY · PRESS X TO FIRE"
    : null;
}
function respawnFollowupPrompt(player, pending, readyBefore, readyAfter) {
  if (!pending) return { text: null, pending: false };
  if (!(readyBefore > 0 && readyAfter <= 0)) return { text: null, pending: true };
  return { text: missileControlPrompt(player), pending: false };
}
function playerShotDamage(angle, laser = false, overdrive = false, laserBoost = false) {
  const center = Math.abs(Number(angle) || 0) < 0.001,
    base = laser ? 1.2 : center ? 1 : 0.35,
    overdriveBonus = overdrive ? (laser || center ? 1 : 0.25) : 0;
  return base + overdriveBonus + (laserBoost ? 1 : 0);
}
const LASER_MAX_TRAVEL = 620;
function advancePlayerProjectileInPlace(projectile, dt) {
  if (!projectile) return false;
  const step = Math.max(0, Number(dt) || 0),
    vx = Number(projectile.vx) || 0,
    vy = Number(projectile.vy) || 0,
    dx = vx * step,
    dy = vy * step;
  if (projectile.kind !== "laser") {
    projectile.x = (Number(projectile.x) || 0) + dx;
    projectile.y = (Number(projectile.y) || 0) + dy;
    return true;
  }
  const distance = Math.hypot(dx, dy),
    travelled = Math.max(0, Number(projectile.travel) || 0),
    remaining = Math.max(0, LASER_MAX_TRAVEL - travelled),
    ratio = distance > 0 ? Math.min(1, remaining / distance) : 0;
  projectile.x = (Number(projectile.x) || 0) + dx * ratio;
  projectile.y = (Number(projectile.y) || 0) + dy * ratio;
  projectile.travel = travelled + distance * ratio;
  projectile.rangeExpired = projectile.travel >= LASER_MAX_TRAVEL;
  if (projectile.rangeExpired) projectile.damage = 0;
  return !projectile.rangeExpired;
}
function consumeBossHitInPlace(projectile) {
  const damage = Math.max(0, Number(projectile?.damage) || 0);
  if (!projectile || projectile.bossHit || damage <= 0) return 0;
  projectile.bossHit = true;
  projectile.damage = 0;
  projectile.pierce = 0;
  return damage;
}
function weaponProgressDropForEnemyKill(killCount, enemyType, player, level = Number.POSITIVE_INFINITY) {
  const upgrade = I(player, level),
    kills = Math.max(0, Math.floor(Number(killCount) || 0));
  if (!upgrade || (enemyType !== "elite" && (kills === 0 || kills % 3 !== 0))) return null;
  return {
    type: enemyType === "elite" ? "cache" : "signal",
    amount: enemyType === "elite" ? 2 : 1,
    weapon: weaponDisplayName(upgrade.id),
    progress: `${Math.max(0, player.shards || 0)}/${upgrade.cost}`,
  };
}
function powerupDropForEnemyKill(killCount) {
  const kills = Math.max(0, Math.floor(Number(killCount) || 0));
  if (kills === 0 || kills % 10 !== 0) return null;
  return ["shield-cell", "overdrive", null, "overdrive"][(kills / 10 - 1) % 4];
}
function applyWeaponPickup(player, type, duration = 6, level = Number.POSITIVE_INFINITY) {
  const upgrade = { trident: "spread", seeker: "missile", lance: "laser" }[type];
  if (!upgrade) return { applied: !1, installed: !1, boosted: !1, upgrade: null };
  if (upgrade === "laser" && !laserAvailableForLevel(level))
    return { applied: !1, installed: !1, boosted: !1, upgrade };
  if (!player.upgrades.includes(upgrade)) {
    player.upgrades.push(upgrade);
    return { applied: !0, installed: !0, boosted: !1, upgrade };
  }
  player.weaponBoost = upgrade;
  player.weaponBoostTime = Math.max(player.weaponBoostTime || 0, Math.max(0, duration));
  if (upgrade === "missile") player.missile = Math.min(player.missile || 0, 0);
  return { applied: !0, installed: !1, boosted: !0, upgrade };
}
function advanceWeaponBoostInPlace(player, dt) {
  player.weaponBoostTime = Math.max(0, (player.weaponBoostTime || 0) - Math.max(0, dt));
  if (player.weaponBoostTime === 0) player.weaponBoost = null;
  return player;
}
function selectAnchorTarget(anchor, enemies, maxDistance = 290) {
  const current = anchor.anchorTarget;
  const valid = (enemy) =>
    enemy &&
    enemy !== anchor &&
    enemy.hp > 0 &&
    enemy.type !== "warden-anchor" &&
    Math.hypot(enemy.x - anchor.x, enemy.y - anchor.y) <= maxDistance;
  if (valid(current)) return current;
  let best = null,
    bestDistance = maxDistance;
  for (const enemy of enemies) {
    if (!valid(enemy)) continue;
    const distance = Math.hypot(enemy.x - anchor.x, enemy.y - anchor.y);
    if (distance < bestDistance) ((best = enemy), (bestDistance = distance));
  }
  return best;
}
function anchorProtectedDamage(hp, damage, linked) {
  const amount = Math.max(0, Number(damage) || 0);
  return linked ? Math.max(1, hp - Math.max(1, Math.ceil(amount * 0.4))) : Math.max(0, hp - amount);
}
function advanceBulwarkGuardInPlace(enemy, dt) {
  const cycle = 2.15,
    step = Math.max(0, Number(dt) || 0);
  enemy.guardClock = ((Number(enemy.guardClock) || 0) + step) % cycle;
  enemy.shieldClosed = enemy.guardClock < 0.9;
  return enemy;
}
function advanceWardenAnchorInPlace(enemy, dt, playerY, linked) {
  const step = Math.max(0, Number(dt) || 0);
  if (linked) {
    enemy.wardenMode = "support";
    enemy.y = (Number(enemy.base) || 0) + Math.sin((Number(enemy.age) || 0) * 0.72) * 8;
    return { mode: enemy.wardenMode, speed: -48 };
  }
  enemy.wardenMode = "pursuit";
  const targetY = Number.isFinite(playerY) ? playerY : enemy.y;
  enemy.y = ie(enemy.y, targetY, Math.min(1, step * 0.9));
  return { mode: enemy.wardenMode, speed: -82 };
}
function collectX1xStreakInPlace(streak, window = 4) {
  streak.count = streak.remaining > 0 ? Math.min(9, (streak.count || 0) + 1) : 1;
  streak.remaining = Math.max(0, window);
  streak.best = Math.max(streak.best || 0, streak.count);
  return streak;
}
function advanceX1xStreakInPlace(streak, dt) {
  streak.remaining = Math.max(0, (streak.remaining || 0) - Math.max(0, dt));
  if (streak.remaining === 0) streak.count = 0;
  return streak;
}
const WAVE_READY_DURATION = 4;
function createWaveReady(level = 1) {
  const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
  return {
    level: safeLevel,
    remaining: WAVE_READY_DURATION,
    duration: WAVE_READY_DURATION,
    complete: false,
  };
}
function advanceWaveReadyInPlace(ready, dt) {
  if (!ready || ready.complete) return false;
  ready.remaining = Math.max(0, ready.remaining - Math.max(0, Number(dt) || 0));
  if (ready.remaining > 0) return false;
  ready.complete = true;
  return true;
}
const X1X_LEVEL_AVAILABLE = 34,
  X1X_COMBAT_AVAILABLE = 30,
  X1X_AMBIENT_AVAILABLE = 4,
  X1X_ACTIVE_CAP = 2,
  X1X_BONUS_THRESHOLD = 30,
  X1X_SCORE_MULTIPLIER = 10,
  X1X_AMBIENT_PROGRESS = Object.freeze([0.18, 0.4, 0.63, 0.84]),
  X1X_AMBIENT_LANES = Object.freeze([180, 350, 245, 385]);
function x1xAmbientDropPlan(level, index) {
  const slot = Math.floor(Number(index));
  if (slot < 0 || slot >= X1X_AMBIENT_AVAILABLE) return null;
  const mirror = Math.max(1, Math.floor(Number(level) || 1)) % 2 === 1;
  return {
    progress: X1X_AMBIENT_PROGRESS[slot],
    y: mirror ? 540 - X1X_AMBIENT_LANES[slot] : X1X_AMBIENT_LANES[slot],
  };
}
function createX1xLevelChallenge(startScore = 0) {
  return {
    available: X1X_LEVEL_AVAILABLE,
    combatAvailable: X1X_COMBAT_AVAILABLE,
    ambientAvailable: X1X_AMBIENT_AVAILABLE,
    threshold: X1X_BONUS_THRESHOLD,
    multiplier: X1X_SCORE_MULTIPLIER,
    startScore: Math.max(0, Math.floor(Number(startScore) || 0)),
    spawned: 0,
    combatQueued: 0,
    combatSpawned: 0,
    ambientSpawned: 0,
    collected: 0,
    lost: 0,
    settled: null,
  };
}
function queueX1xEnemyDropInPlace(challenge) {
  if (!challenge || challenge.settled) return false;
  const committed = (challenge.combatQueued || 0) + (challenge.combatSpawned || 0);
  if (committed >= (challenge.combatAvailable || X1X_COMBAT_AVAILABLE)) return false;
  challenge.combatQueued = (challenge.combatQueued || 0) + 1;
  return true;
}
function releaseX1xEnemyDropsInPlace(challenge, room = 1) {
  if (!challenge || challenge.settled) return 0;
  const capacity = Math.max(0, Math.floor(Number(room) || 0));
  let emitted = 0;
  while (
    emitted < capacity &&
    challenge.combatQueued > 0 &&
    challenge.spawned < challenge.available
  ) {
    challenge.combatQueued--;
    challenge.combatSpawned++;
    challenge.spawned++;
    emitted++;
  }
  return emitted;
}
function advanceX1xDropBudgetInPlace(challenge, elapsed, duration, room = 1) {
  if (!challenge || challenge.settled) return 0;
  const safeDuration = Math.max(0.001, Number(duration) || 0.001),
    progress = Math.max(0, Number(elapsed) || 0),
    capacity = Math.max(0, Math.floor(Number(room) || 0)),
    ambientAvailable = challenge.ambientAvailable || X1X_AMBIENT_AVAILABLE;
  let emitted = 0;
  while (
    emitted < capacity &&
    challenge.ambientSpawned < ambientAvailable &&
    challenge.spawned < challenge.available &&
    progress >= X1X_AMBIENT_PROGRESS[challenge.ambientSpawned] * safeDuration
  ) {
    challenge.ambientSpawned++;
    challenge.spawned++;
    emitted++;
  }
  return emitted;
}
function collectX1xForLevelInPlace(challenge) {
  if (!challenge || challenge.settled) return challenge;
  const unresolved = challenge.spawned - challenge.collected - challenge.lost;
  if (unresolved > 0) challenge.collected++;
  return challenge;
}
function loseX1xForLevelInPlace(challenge) {
  if (!challenge || challenge.settled) return challenge;
  const unresolved = challenge.spawned - challenge.collected - challenge.lost;
  if (unresolved > 0) challenge.lost++;
  return challenge;
}
function settleX1xLevelBonus(score, challenge) {
  if (challenge?.settled) return challenge.settled;
  const currentScore = Math.max(0, Math.floor(Number(score) || 0)),
    startScore = Math.min(currentScore, Math.max(0, challenge?.startScore || 0)),
    levelScore = currentScore - startScore,
    earned = (challenge?.collected || 0) >= (challenge?.threshold || X1X_BONUS_THRESHOLD),
    multiplier = challenge?.multiplier || X1X_SCORE_MULTIPLIER,
    bonus = earned ? levelScore * (multiplier - 1) : 0,
    result = Object.freeze({
      score: currentScore + bonus,
      levelScore,
      bonus,
      earned,
      collected: challenge?.collected || 0,
      available: challenge?.available || X1X_LEVEL_AVAILABLE,
      threshold: challenge?.threshold || X1X_BONUS_THRESHOLD,
      multiplier,
    });
  if (challenge) challenge.settled = result;
  return result;
}
function laserAvailableForLevel(level = Number.POSITIVE_INFINITY) {
  const value = Number(level);
  return !Number.isFinite(value) || Math.floor(value) >= 5;
}
function I(e, level = Number.POSITIVE_INFINITY) {
  const upgrade = m.find((n) => !e.upgrades.includes(n.id)) || null;
  return upgrade?.id === "laser" && !laserAvailableForLevel(level) ? null : upgrade;
}
function en(e) {
  const n = /^(?:Digit|Numpad)([123])$/.exec(e);
  return n ? Number(n[1]) - 1 : -1;
}
function O(e, n = !1) {
  const t = I(e);
  return !n && t && e.shards >= t.cost
    ? `${t.name} READY \xB7 PRESS ${m.indexOf(t) + 1}`
    : null;
}
function nn(e, n, t, r = 1.2) {
  return !t && (e < 0 || n - e >= r);
}
const F = 2.75;
function _(e) {
  return e >= 15 ? 3 : e >= 10 ? 2.5 : e >= 6 ? 2 : e >= 3 ? 1.5 : 1;
}
function tn() {
  return {
    kills: 0,
    remaining: 0,
    multiplier: 1,
    maxChain: 0,
    maxMultiplier: 1,
  };
}
function rn(e) {
  const n = e.kills + 1,
    t = _(n);
  return {
    kills: n,
    remaining: F,
    multiplier: t,
    maxChain: Math.max(e.maxChain, n),
    maxMultiplier: Math.max(e.maxMultiplier, t),
  };
}
function an(e, n) {
  if (e.kills === 0) return e;
  const t = Math.max(0, e.remaining - Math.max(0, n));
  return t > 0 ? { ...e, remaining: t } : W(e);
}
function on(e, n) {
  return (
    e.kills === 0 ||
      ((e.remaining = Math.max(0, e.remaining - Math.max(0, n))),
      e.remaining === 0 && ((e.kills = 0), (e.multiplier = 1))),
    e
  );
}
function W(e) {
  return { ...e, kills: 0, remaining: 0, multiplier: 1 };
}
function cn(e, n, t = 1) {
  return e === "enemy" ? Math.round(n * u(t, 1, 3)) : n;
}
function createArcadeScoreBurst(x, y, award, multiplier = 1, emphasized = false) {
  const points = Math.max(0, Math.round(Number(award) || 0)),
    combo = Math.max(1, Number(multiplier) || 1),
    tier = emphasized === true;
  return {
    x: Number(x) || 0,
    y: Number(y) || 0,
    age: 0,
    life: tier ? 1.08 : 0.72,
    rise: tier ? 28 : 24,
    text: tier ? `COMBO ×${combo} · +${points}` : `+${points}`,
    emphasized: tier,
  };
}
function advanceArcadeScoreBurstsInPlace(bursts, dt) {
  const step = Math.max(0, Number(dt) || 0);
  let write = 0;
  for (let read = 0; read < bursts.length; read++) {
    const burst = bursts[read];
    burst.age += step;
    burst.y -= burst.rise * step;
    if (burst.age < burst.life) bursts[write++] = burst;
  }
  bursts.length = write;
  return bursts;
}
function un(e) {
  switch (e) {
    case "dart":
    case "sine":
    case "aim":
    case "sentinel":
    case "turret":
    case "skim":
    case "elite":
    case "interceptor":
    case "splitter":
    case "bulwark":
    case "weaver":
    case "rift-manta":
    case "arc-lancer":
    case "null-sower":
      return !0;
    default:
      return !1;
  }
}
function L(e = 0, n = 540) {
  let t = -1 / 0,
    r = 1 / 0;
  for (let a = 0; a < h.length; a++) {
    const o = k(a),
      i = e - o.dy,
      c = n - (o.dy + o.height),
      s = S(a, { x: 0, y: i }).y,
      d = S(a, { x: 0, y: c }).y;
    ((t = Math.max(t, Math.min(s, d))), (r = Math.min(r, Math.max(s, d))));
  }
  return { top: t, bottom: r };
}
function B(e, n = 0, t = 540, r = 4, a = 2) {
  const o = L(n, t),
    i = (Math.max(1, e) + Math.max(1, r)) / 2 - a - 1;
  return { top: o.top - i, bottom: o.bottom + i };
}
function sn(e, n, t = 0, r = 540) {
  const a = B(n, t, r);
  return u(e, a.top, a.bottom);
}
function clampEnemyVisualY(
  centerY,
  hitHeight,
  renderHeight = hitHeight,
  top = 0,
  bottom = 540,
  padding = 2,
) {
  const reach = B(hitHeight, top, bottom),
    half = Math.max(1, Number(hitHeight) || 1, Number(renderHeight) || 1) / 2 +
      Math.max(0, Number(padding) || 0),
    minimum = Math.max(reach.top, top + half),
    maximum = Math.min(reach.bottom, bottom - half);
  return u(centerY, minimum, Math.max(minimum, maximum));
}
function ln(e, n = 700, t = q, r = l.landmark) {
  return e + (t - n) / r;
}
function fn(e, n = 1) {
  const t = ["bulwark", "turret", "elite", "boss", "fork-hunter"].includes(e),
    r = ["orb", "weaver", "rift-manta", "splitter", "null-sower", "phase-halo", "orbit-razor"].includes(e),
    a = u(n, 0, 1);
  return {
    impactSound: r ? "impact-electric" : t ? "impact-armor" : "impact-light",
    recoil: t ? 3 : r ? 2 : 1,
    flash: t ? 0.09 : 0.07,
    cameraKick: t ? 0.8 : r ? 0.55 : 0.35,
    sparkInterval: a < 0.3 ? 0.32 : a < 0.6 ? 0.68 : 0,
    electricArc: r || t,
  };
}
function hn(e, n, t = !0) {
  const r = Number.isFinite(n) ? Math.max(0, n) : 0;
  ((e.hitArcRemaining = Math.max(0, (Number(e.hitArcRemaining) || 0) - r)),
    (e.damageClock = Math.max(0, Number(e.damageClock) || 0)));
  const a = e.damageTier === 2 ? 0.32 : e.damageTier === 1 ? 0.68 : 0;
  return a
    ? ((e.damageClock += r),
      e.damageClock < a || !t ? 0 : ((e.damageClock -= a), 1))
    : ((e.damageClock = 0), 0);
}
function dn(e, n = 0, t = 60) {
  const r = ["#efffff", "#ffd05b", "#17143c", "#4b78d8", "#66f7e8"],
    a = [];
  for (let o = 0; o < t; o++) {
    const i = o * 2.399963,
      c = 55 + (o % 9) * 12;
    a.push({
      x: e.x + ((o % 6) - 3) * 3,
      y: e.y + (Math.floor(o / 6) - 5) * 3,
      vx: Math.cos(i) * c,
      vy: Math.sin(i) * c - 25,
      w: 2 + (o % 3),
      h: 2 + ((o >> 1) % 3),
      color: r[(o + n) % r.length],
      life: 1.2,
    });
  }
  return a;
}
function mn(e, n) {
  const t = Number.isFinite(n) ? Math.max(0, n) : 0,
    r = Math.exp(-1.2 * t),
    a = Math.exp(-0.5 * t);
  for (const o of e)
    ((o.x += o.vx * t),
      (o.y += o.vy * t),
      (o.vx *= r),
      (o.vy = o.vy * a + 190 * t),
      (o.life -= t));
  return (
    y(
      e,
      (o) =>
        o.life > 0 &&
        Number.isFinite(o.x) &&
        Number.isFinite(o.y) &&
        Number.isFinite(o.vx) &&
        Number.isFinite(o.vy),
    ),
    e
  );
}
function xn(e) {
  return u((Math.max(0, Number(e) || 0) - 0.72) / 0.55, 0, 0.92);
}
function gn(e, n, t = !0, r = !0) {
  return e.pendingShots > 0
    ? !t || !r
      ? ((e.pendingShots = 0), (e.pendingShotDelay = 0), 0)
      : ((e.pendingShotDelay -= Math.max(0, n)),
        e.pendingShotDelay > 0
          ? 0
          : (e.pendingShots--, (e.pendingShotDelay = 0), 1))
    : 0;
}
function pn(e, n, t = !0) {
  const r = Math.max(0, n);
  return t
    ? ((e.readableAge = (e.readableAge || 0) + r),
      (!e.lancerPhase || e.lancerPhase === "entry") &&
        (e.lancerPhase = "windup"),
      e.lancerPhase === "windup" &&
        e.readableAge >= 0.42 &&
        ((e.lancerPhase = "dash"), (e.phaseClock = 0)),
      (e.phaseClock = (e.phaseClock || 0) + r),
      e.lancerPhase === "dash" &&
        e.phaseClock >= 0.42 &&
        ((e.lancerPhase = "recovery"), (e.phaseClock = 0)),
      e.lancerPhase === "recovery" &&
        e.lancerShot &&
        e.phaseClock >=
          Math.max(0.62, 0.95 * u(Number(e.cooldownFactor) || 1, 0.6, 2.05)) &&
        ((e.lancerPhase = "windup"),
        (e.phaseClock = 0),
        (e.readableAge = 0),
        (e.lancerShot = !1)),
      e.lancerPhase === "recovery" && e.phaseClock >= 0.3 && !e.lancerShot
        ? ((e.lancerShot = !0), { dash: !1, release: !0 })
        : { dash: e.lancerPhase === "dash", release: !1 })
    : ((e.readableAge = 0),
      (e.lancerPhase = "entry"),
      { dash: !1, release: !1 });
}
function advancePhaseHaloInPlace(enemy, dt, playerY, top = 104, bottom = 404) {
  const step = Math.max(0, Number(dt) || 0),
    floor = Math.min(Number(top) || 0, Number(bottom) || 0),
    ceiling = Math.max(Number(top) || 0, Number(bottom) || 0);
  enemy.phaseHaloState ||= "glide";
  enemy.phaseHaloClock = (Number(enemy.phaseHaloClock) || 0) + step;
  if (enemy.phaseHaloState === "glide" && enemy.phaseHaloClock >= 1.1) {
    enemy.phaseHaloState = "charge";
    enemy.phaseHaloClock = 0;
    enemy.telegraph = 0.42;
    const tracked = u(Number(playerY) || (floor + ceiling) / 2, floor, ceiling);
    enemy.phaseHaloTarget = u(floor + ceiling - tracked, floor, ceiling);
  }
  if (enemy.phaseHaloState === "charge") {
    enemy.telegraph = Math.max(0, (Number(enemy.telegraph) || 0) - step);
    if (enemy.telegraph === 0) {
      const mirrored = Number.isFinite(enemy.phaseHaloTarget)
        ? u(enemy.phaseHaloTarget, floor, ceiling)
        : u(floor + ceiling - u(Number(playerY) || (floor + ceiling) / 2, floor, ceiling), floor, ceiling);
      enemy.y = mirrored;
      enemy.base = mirrored;
      enemy.phaseHaloState = "recover";
      enemy.phaseHaloClock = 0;
      return { mode: "recover", speed: -58, warped: !0, release: !0 };
    }
    return { mode: "charge", speed: -36, warped: !1, release: !1 };
  }
  if (enemy.phaseHaloState === "recover" && enemy.phaseHaloClock >= 0.75) {
    enemy.phaseHaloState = "glide";
    enemy.phaseHaloClock = 0;
  }
  return {
    mode: enemy.phaseHaloState,
    speed: enemy.phaseHaloState === "recover" ? -58 : -92,
    warped: !1,
    release: !1,
  };
}
function advanceCoilViperInPlace(enemy, dt) {
  const step = Math.max(0, Number(dt) || 0);
  enemy.coilAttackClock = (Number(enemy.coilAttackClock) || 0) + step;
  const release = enemy.coilAttackClock >= 1.3;
  if (release) enemy.coilAttackClock %= 1.3;
  return {
    speed: -108,
    offset: Math.sin((Number(enemy.age) || 0) * 3.1) * 70,
    release,
  };
}
function advanceCoilPulseInPlace(projectile, dt) {
  const step = Math.max(0, Number(dt) || 0);
  projectile.age = (Number(projectile.age) || 0) + step;
  projectile.x = (Number(projectile.x) || 0) + (Number(projectile.vx) || 0) * step;
  projectile.y =
    (Number(projectile.originY) || 0) +
    Math.sin(projectile.age * (Number(projectile.waveFreq) || 0)) *
      (Number(projectile.waveAmp) || 0);
  return projectile;
}
function advanceForkHunterInPlace(enemy, dt, playerY) {
  const step = Math.max(0, Number(dt) || 0);
  enemy.forkState ||= "track";
  enemy.forkClock = (Number(enemy.forkClock) || 0) + step;
  if (enemy.forkState === "track") {
    enemy.y += ((Number(playerY) || enemy.y) - enemy.y) * u(step * 2.4, 0, 1);
    enemy.base = enemy.y;
    if (enemy.forkClock >= 0.85) {
      enemy.forkState = "brace";
      enemy.forkClock = 0;
      enemy.telegraph = 0.44;
    }
  } else if (enemy.forkState === "brace") {
    enemy.telegraph = Math.max(0, (Number(enemy.telegraph) || 0) - step);
    if (enemy.forkClock >= 0.44) {
      enemy.forkState = "recover";
      enemy.forkClock = 0;
      return { mode: "recover", speed: -54, release: !0 };
    }
  } else if (enemy.forkClock >= 0.7) {
    enemy.forkState = "track";
    enemy.forkClock = 0;
  }
  return {
    mode: enemy.forkState,
    speed: enemy.forkState === "brace" ? -38 : enemy.forkState === "recover" ? -54 : -116,
    release: !1,
  };
}
function forkHunterSlug(enemy, projectileFactor = 1) {
  return {
    x: Number(enemy.x) || 0,
    y: Number(enemy.y) || 0,
    vx: -430 * u(Number(projectileFactor) || 1, 0.8, 1.4),
    vy: 0,
    r: 9,
    color: "#ffe36d",
    kind: "rail-slug",
  };
}
function advanceOrbitRazorInPlace(enemy, dt) {
  const step = Math.max(0, Number(dt) || 0),
    age = Number(enemy.age) || 0;
  enemy.orbitAttackClock = (Number(enemy.orbitAttackClock) || 0) + step;
  const release = enemy.orbitAttackClock >= 1.65;
  if (release) enemy.orbitAttackClock %= 1.65;
  return {
    speed: -96 + Math.cos(age * 2.6) * 55,
    offset: Math.sin(age * 2.6) * 56,
    release,
  };
}
function orbitRazorBlade(enemy, projectileFactor = 1) {
  const factor = u(Number(projectileFactor) || 1, 0.8, 1.4);
  return {
    x: Number(enemy.x) || 0,
    y: Number(enemy.y) || 0,
    vx: -205 * factor,
    vy: -105 * factor,
    r: 8,
    color: "#ff72d7",
    kind: "orbit-blade",
    turnRate: 2.15,
    life: 1.4,
  };
}
function advanceOrbitBladeInPlace(projectile, dt) {
  const step = Math.max(0, Number(dt) || 0),
    angle = (Number(projectile.turnRate) || 0) * step,
    cosine = Math.cos(angle),
    sine = Math.sin(angle),
    vx = Number(projectile.vx) || 0,
    vy = Number(projectile.vy) || 0;
  projectile.vx = vx * cosine - vy * sine;
  projectile.vy = vx * sine + vy * cosine;
  projectile.x = (Number(projectile.x) || 0) + projectile.vx * step;
  projectile.y = (Number(projectile.y) || 0) + projectile.vy * step;
  projectile.life = Math.max(0, (Number(projectile.life) || 0) - step);
  return projectile.life > 0;
}
function advanceNullSeedInPlace(seed, dt) {
  const step = Math.max(0, Number(dt) || 0);
  seed.fuse = Math.max(0, (Number(seed.fuse) || 0) - step);
  seed.vx = ie(Number(seed.vx) || 0, -38, u(step * 2.2, 0, 1));
  if (seed.fuse === 0 && !seed.burst) {
    seed.burst = !0;
    return !0;
  }
  return !1;
}
function nullSowerBurst(seed, projectileFactor = 1) {
  const speed = 155 * u(Number(projectileFactor) || 1, 0.7, 1.6);
  return [-0.58, 0, 0.58].map((angle) => ({
    x: Number(seed.x) || 0,
    y: Number(seed.y) || 0,
    vx: -Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    r: 6,
    color: "#ffbf57",
    kind: "void-petal",
  }));
}
function yn(e) {
  return e === "elite" || e === "boss"
    ? {
        kind: "heavy",
        sound: "big-explosion",
        chunks: 24,
        sparks: 12,
        shake: 7,
      }
    : ["orb", "weaver", "rift-manta", "splitter", "null-sower", "phase-halo", "orbit-razor"].includes(e)
      ? {
          kind: "electric",
          sound: "explosion-electric",
          chunks: 8,
          sparks: 10,
          shake: 3,
        }
      : ["bulwark", "turret", "fork-hunter"].includes(e)
        ? {
            kind: "armor",
            sound: "explosion-small",
            chunks: 16,
            sparks: 5,
            shake: 4,
          }
        : {
            kind: "sharp",
            sound: "explosion-small",
            chunks: 9,
            sparks: 3,
            shake: 2,
          };
}
function bn(e, n, t = !0) {
  return {
    trigger: !!t && e > 1 && n === 1,
    armed: n > 1 ? !0 : n === 1 ? !1 : t,
  };
}
const H = { ordinary: 1, upgrade: 2, critical: 3 };
function vn(e, n, t = 2, r = "ordinary") {
  const a = H[r] || H.ordinary;
  return e.remaining > 0 && e.priority > a
    ? e
    : { text: n, remaining: t, priority: a };
}
function Mn(e, n) {
  const t = Math.max(0, e.remaining - Math.max(0, n));
  return t > 0
    ? { ...e, remaining: t }
    : { text: "", remaining: 0, priority: 0 };
}
function kn(e, n) {
  const t = O(e, n);
  return { text: t, repeated: n || !!t };
}
function En(e, n) {
  return ((e.lastDamageCause = n), n);
}
function Sn(e) {
  e.lastDamageCause = null;
}
const K = "moltwing-best-score-v1";
function U(e) {
  try {
    const n = Number.parseInt(e?.getItem(K) ?? "0", 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}
function wn({ score: e = 0, settled: n = null, preview: t = !1 }, r) {
  if (n) return n;
  const a = Math.max(0, Math.floor(Number(e) || 0)),
    o = U(r),
    i = !t && a > o,
    c = Math.max(a, o),
    s = { score: a, previousBest: o, best: c, newBest: i };
  if (i)
    try {
      r?.setItem(K, String(c));
    } catch {}
  return s;
}
function Y(e) {
  return e < f[1] ? 0 : e < f[2] ? 1 : 2;
}
function G(e, n = 128) {
  return Math.max(0, e) * n;
}
function Nn(e, n, t = 128) {
  return e + Math.max(0, n) * Math.max(0, t);
}
function b(e, n = 1) {
  return -Math.max(0, e) * Math.max(0, n);
}
function Cn(e, n, t = 1) {
  if (!(n > 0)) return 0;
  const r = Math.max(0, e) * Math.max(0, t);
  return r === 0 ? 0 : -(r % n);
}
function Pn(e, n = !1) {
  return {
    far: b(e, n ? 0.015 : l.far),
    landmark: b(e, n ? 0.62 : l.landmark),
    rail: b(e, n ? 0.62 : l.rail),
  };
}
const ACT_WORLDS = ["containment", "foundry", "breach"];
const WORLD_JOURNEY = [
  "containment", "foundry", "breach",
  "data-forge", "ember-foundry", "ion-citadel",
  "frozen-relay", "void-archive", "overgrown-array",
];
function worldStagesForWave(level) {
  const n = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
  if (n === 1) return [...ACT_WORLDS];
  const start = (4 * (n - 1)) % WORLD_JOURNEY.length;
  return [0, 1, 2].map((slot) => WORLD_JOURNEY[(start + slot) % WORLD_JOURNEY.length]);
}
const WORLD_RAILS = {
  containment: "containment", foundry: "foundry", breach: "breach",
  "data-forge": "foundry", "ember-foundry": "foundry", "ion-citadel": "breach",
  "frozen-relay": "containment", "void-archive": "breach", "overgrown-array": "containment",
};
function worldRailSet(id) {
  return WORLD_RAILS[id] || "containment";
}
function Rn(e, level = 1) {
  const n = V(e),
    stages = worldStagesForWave(level);
  return {
    current: worldRailSet(stages[n.act]),
    previous: worldRailSet(stages[n.previous]),
    mix: n.mix,
  };
}
function V(e, n = 4) {
  const t = Y(e),
    r = f[t],
    a = t > 0 ? u((e - r) / n, 0, 1) : 1;
  return { act: t, previous: t > 0 ? t - 1 : 0, mix: a };
}
function An(e, n, t = !1) {
  const a = f[e],
    o = f[e + 1],
    i = u((n - a) / (o - a), 0, 1),
    width = q + 192,
    height = width * (540 / 1152),
    travel = width - q;
  return {
    x: -travel * i * (t ? 0.32 : 1),
    y: (540 - height) / 2,
    width,
    height,
  };
}
function backgroundThemePlacement(distance, reducedMotion = false, sourceWidth = 1672, sourceHeight = 941) {
  const width = q + 96,
    height = width * (sourceHeight / sourceWidth),
    travel = width - q,
    phase = ((Math.max(0, distance) * (reducedMotion ? 0.12 : 0.32)) / travel) % 2,
    pingPong = phase <= 1 ? phase : 2 - phase;
  return {
    x: -travel * pingPong,
    y: (ee - height) / 2,
    width,
    height,
  };
}
function Tn(e, n, t, r) {
  return n + (e - n) * Math.exp(-Math.max(0, r) * Math.max(0, t));
}
const Z = [
    { id: "tank-bank", act: 0, distance: 900 },
    { id: "broken-pod", act: 0, distance: 2850 },
    { id: "blast-door", act: 0, distance: 5e3 },
    { id: "server-stack", act: 1, distance: 7e3 },
    { id: "robot-arm", act: 1, distance: 9300 },
    { id: "security-gate", act: 1, distance: 11700 },
    { id: "rupture-fragments", act: 2, distance: 13400 },
    { id: "broken-rings", act: 2, distance: 15800 },
    { id: "fold-exit", act: 2, distance: 17400 },
  ],
  Dn = {
    containment: {
      ceiling: { source: [765, 145], alpha: [0, 0, 765, 103] },
      floor: { source: [764, 153], alpha: [0, 56, 764, 153] },
    },
    foundry: {
      ceiling: { source: [765, 145], alpha: [0, 0, 765, 122] },
      floor: { source: [764, 153], alpha: [0, 56, 764, 153] },
    },
    breach: {
      ceiling: { source: [765, 145], alpha: [0, 0, 765, 133] },
      floor: { source: [764, 153], alpha: [0, 12, 764, 153] },
    },
  },
  In = {
    "tank-bank": {
      act: "containment",
      edge: "floor",
      overlap: 14,
      drawWidth: 250,
      source: [414, 275],
      alpha: [6, 6, 408, 269],
    },
    "broken-pod": {
      act: "containment",
      edge: "floor",
      overlap: 14,
      drawWidth: 235,
      source: [480, 297],
      alpha: [6, 6, 474, 291],
    },
    "blast-door": {
      act: "containment",
      edge: "floor",
      overlap: 28,
      drawWidth: 270,
      source: [462, 274],
      alpha: [6, 6, 456, 268],
    },
    "server-stack": {
      act: "foundry",
      edge: "floor",
      overlap: 14,
      drawWidth: 190,
      source: [272, 281],
      alpha: [6, 6, 266, 275],
    },
    "robot-arm": {
      act: "foundry",
      edge: "ceiling",
      overlap: 32,
      drawWidth: 230,
      source: [359, 275],
      alpha: [6, 6, 353, 269],
    },
    "security-gate": {
      act: "foundry",
      edge: "floor",
      overlap: 30,
      drawWidth: 245,
      source: [288, 277],
      alpha: [6, 6, 282, 271],
    },
    "rupture-fragments": {
      act: "breach",
      edge: "floor",
      overlap: 14,
      drawWidth: 250,
      source: [327, 288],
      alpha: [6, 6, 321, 282],
    },
    "broken-rings": {
      act: "breach",
      edge: "floor",
      overlap: 28,
      drawWidth: 245,
      source: [425, 288],
      alpha: [6, 6, 419, 282],
    },
    "fold-exit": {
      act: "breach",
      edge: "floor",
      overlap: 32,
      drawWidth: 270,
      source: [460, 289],
      alpha: [6, 6, 454, 283],
    },
  };
function z(e, n) {
  const t = Dn[e]?.[n];
  if (!t) return NaN;
  const r = Math.min(n === "ceiling" ? 105 : 96, t.source[1] * 0.72),
    a = r / t.source[1];
  return n === "ceiling" ? t.alpha[3] * a : 540 - r + t.alpha[1] * a;
}
function X(e) {
  return In[e];
}
function On(e) {
  const n = X(e);
  if (!n) return null;
  const t = n.drawWidth / n.source[0],
    r = n.source[1] * t,
    a = z(n.act, n.edge),
    o = a + (n.edge === "floor" ? n.overlap : -n.overlap),
    i = n.edge === "ceiling" ? o - n.alpha[1] * t : o - n.alpha[3] * t;
  return {
    width: n.drawWidth,
    height: r,
    y: i,
    contact: n.edge === "ceiling" ? i + n.alpha[1] * t : i + n.alpha[3] * t,
    surface: a,
    overlap: n.overlap,
  };
}
function Fn(e, n = q, t = l.landmark) {
  return Z.map((r, a) => ({
    ...r,
    index: a,
    x: n + (r.distance - e) * t,
  })).filter((r) => r.x > -220 && r.x < n + 260);
}
function $(e, n, t) {
  return {
    left: e + t.dx,
    right: e + t.dx + t.width,
    top: n + t.dy,
    bottom: n + t.dy + t.height,
  };
}
function renderBoundsVisible(x, y, width = 0, height = 0, margin = 24) {
  if (!Number.isFinite(x)
    || !Number.isFinite(y)
    || !Number.isFinite(width)
    || !Number.isFinite(height)
    || !Number.isFinite(margin)) return false;
  const halfWidth = Math.max(0, width) / 2,
    halfHeight = Math.max(0, height) / 2,
    safeMargin = Math.max(0, margin);
  return x + halfWidth >= -safeMargin
    && x - halfWidth <= q + safeMargin
    && y + halfHeight >= -safeMargin
    && y - halfHeight <= ee + safeMargin;
}
function _n(e, n, t, r = { left: 0, right: q, top: 0, bottom: 540 }) {
  const a = $(e, n, t);
  return {
    x: e + Math.max(0, r.left - a.left) - Math.max(0, a.right - r.right),
    y: n + Math.max(0, r.top - a.top) - Math.max(0, a.bottom - r.bottom),
  };
}
function clampPickupReachY(e, n = GENERATED_COMBAT_BOUNDS, t = 18, r = 38, a = -2) {
  const o = (t + r) / 2 - a,
    i = N.map((_, frame) => {
      const placement = k(frame);
      return {
        top: n.top - placement.dy,
        bottom: n.bottom - placement.dy - placement.height,
      };
    }),
    l = Math.floor(Math.max(...i.map((range) => range.top)) - o) + 1,
    s = Math.ceil(Math.min(...i.map((range) => range.bottom)) + o) - 1;
  return u(e, l, s);
}
function advanceProgressPickupAttractionInPlace(
  pickup,
  player,
  dt,
  grace = 0.65,
  horizontalSpeed = 120,
  verticalSpeed = 180,
) {
  if (
    !pickup ||
    !player ||
    !["signal", "cache"].includes(pickup.type) ||
    (Number(pickup.age) || 0) < grace
  )
    return pickup;
  const seconds = Math.max(0, Number(dt) || 0),
    dx = (Number(player.x) || 0) - (Number(pickup.x) || 0),
    dy = (Number(player.y) || 0) - (Number(pickup.y) || 0);
  pickup.x += u(dx, -horizontalSpeed * seconds, horizontalSpeed * seconds);
  pickup.y += u(dy, -verticalSpeed * seconds, verticalSpeed * seconds);
  return pickup;
}
function j() {
  return {
    time: 0,
    worldDistance: 0,
    eventIndex: 0,
    status: "playing",
    lives: 3,
    boss: null,
  };
}
function Wn(e, n) {
  for (; e.eventIndex < g.length && g[e.eventIndex].time <= n; ) e.eventIndex++;
  return ((e.worldDistance = G(n)), (e.time = n), e);
}
function Ln(e) {
  return (
    e.lives--,
    (e.status = e.lives > 0 ? "life-lost" : "gameover"),
    e.status
  );
}
function Bn(e) {
  return ((e.boss = null), (e.status = "victory"), e.status);
}
function Hn() {
  return j();
}
export {
  authoredRightEdgeX,
  f as ACT_BOUNDARIES,
  le as ACT_NAMES,
  p as BOOST_COOLDOWN,
  C as BOOST_DRAIN,
  R as BOOST_FACTOR,
  P as BOOST_RECHARGE,
  F as CHAIN_WINDOW,
  w as ENCOUNTER_PLACEMENTS,
  T as ENEMY_RENDER_SIZES,
  GENERATED_COMBAT_BOUNDS,
  ee as H,
  N as HERO_FRAME_ANCHORS,
  v as HERO_MISSILE_LAUNCHERS,
  h as HERO_MUZZLES,
  M as HERO_THRUSTERS,
  Z as LANDMARKS,
  te as LEVEL_END,
  g as LEVEL_EVENTS,
  l as MOTION_SPEEDS,
  tt as ARCADE_TEMPO,
  enemyBaseHp,
  enemyMoveFactor,
  stampEnemyProjectile,
  generatedApproachSpeed,
  surfaceAttackLane,
  reenterGeneratedEnemyInPlace,
  GUN_HEAT_PER_SHOT,
  GUN_OVERHEAT_RELEASE,
  createGunHeatState,
  gunCanFire,
  registerGunShotInPlace,
  advanceGunHeatInPlace,
  resetEnemyBodyOffsetInPlace,
  separateEnemyBodiesInPlace,
  advanceWingCohesionInPlace,
  ae as PLAYER_TARGET_SPEED,
  ne as PRE_BOSS_END,
  oe as RUN_SEED,
  m as UPGRADES,
  q as W,
  re as WORLD_SPEED,
  pe as actionHeld,
  pn as advanceArcLancerInPlace,
  advancePhaseHaloInPlace,
  advanceCoilViperInPlace,
  advanceCoilPulseInPlace,
  advanceForkHunterInPlace,
  forkHunterSlug,
  advanceOrbitRazorInPlace,
  orbitRazorBlade,
  advanceOrbitBladeInPlace,
  advanceNullSeedInPlace,
  nullSowerBurst,
  Mn as advanceBanner,
  be as advanceBoostState,
  A as advanceBoostStateInPlace,
  Oe as advanceBossAttack,
  an as advanceChain,
  on as advanceChainInPlace,
  Ae as advanceEnemyAttack,
  hn as advanceEnemyDamageInPlace,
  Ee as advanceMovementTrailsInPlace,
  gn as advancePairedAttackInPlace,
  Ue as advanceParticle,
  Ye as advanceParticlesInPlace,
  mn as advancePixelDeathChunksInPlace,
  Wn as advanceRun,
  je as advanceTerminal,
  Me as advanceTrailEmitterInPlace,
  Nn as advanceWorldDistance,
  Xe as applyBossHit,
  bossHitScore,
  Je as applyDamage,
  qe as applyUpgrade,
  applyWeaponPickup,
  advanceWeaponBoostInPlace,
  selectAnchorTarget,
  anchorProtectedDamage,
  advanceBulwarkGuardInPlace,
  advanceWardenAnchorInPlace,
  collectX1xStreakInPlace,
  advanceX1xStreakInPlace,
  WAVE_READY_DURATION,
  createWaveReady,
  advanceWaveReadyInPlace,
  X1X_LEVEL_AVAILABLE,
  X1X_COMBAT_AVAILABLE,
  X1X_AMBIENT_AVAILABLE,
  X1X_ACTIVE_CAP,
  X1X_BONUS_THRESHOLD,
  X1X_SCORE_MULTIPLIER,
  x1xAmbientDropPlan,
  createX1xLevelChallenge,
  queueX1xEnemyDropInPlace,
  releaseX1xEnemyDropsInPlace,
  advanceX1xDropBudgetInPlace,
  collectX1xForLevelInPlace,
  loseX1xForLevelInPlace,
  settleX1xLevelBonus,
  collectWeaponProgressInPlace,
  weaponProgressDropForEnemyKill,
  powerupDropForEnemyKill,
  playerShotDamage,
  advancePlayerProjectileInPlace,
  consumeBossHitInPlace,
  weaponDisplayName,
  playerArsenalStatus,
  pickupRenderHeight,
  MISSILE_AMMO_PICKUP,
  MISSILE_AMMO_CAP,
  grantMissileAmmoInPlace,
  consumeMissileAmmoInPlace,
  missileAmmoDropForLevelKill,
  missileControlPrompt,
  respawnFollowupPrompt,
  Tn as approachVelocity,
  An as backgroundPlatePlacement,
  backgroundThemePlacement,
  V as backgroundSelection,
  ue as boostActivationBurst,
  ve as boostSpeedFactor,
  Jn as desiredPropulsionVelocity,
  Ie as bossEmitterOrigin,
  Ze as bossPhase,
  ze as bossPhaseTransition,
  D as canTakeDamage,
  ce as capturePreviousPositions,
  _ as chainMultiplier,
  u as clamp,
  sn as clampEnemyReachY,
  clampEnemyVisualY,
  _n as clampPlayerToVisual,
  clampPickupReachY,
  advanceProgressPickupAttractionInPlace,
  Sn as clearDamageCause,
  fn as combatFeedbackProfile,
  y as compactInPlace,
  ye as createBoostState,
  tn as createChainState,
  createDashImpactParts,
  dn as createPixelDeathChunks,
  j as createRunState,
  bn as criticalWarningTransition,
  yn as deathFeedbackProfile,
  ke as emitMovementTrail,
  Qn as emitBoostPoof,
  fe as encounterPlacements,
  B as enemyCenterReachRange,
  Pe as enemyEmitterOrigin,
  un as enemyUsesRangedAttack,
  Ve as eventsBetween,
  k as heroFramePlacement,
  S as heroMuzzleOrigin,
  me as heroThrusterOrigin,
  we as hit,
  Ne as hostileCanAttack,
  ge as inputAction,
  ie as interpolateScalar,
  X as landmarkPlacement,
  ln as landmarkPreviewDistance,
  On as landmarkRenderPlacement,
  b as leftwardOffset,
  Ke as listHasRoom,
  Pn as motionOffsets,
  Se as mulberry32,
  I as nextUpgrade,
  Y as phaseForTime,
  xn as pixelDeathMosaic,
  Ge as projectileImpactCue,
  xe as projectileSpawn,
  Rn as railActIds,
  worldStagesForWave,
  worldRailSet,
  WORLD_JOURNEY,
  z as railVisibleSurface,
  L as reachablePulseEnvelope,
  U as readBestScore,
  O as readyUpgradeCue,
  En as recordDamageCause,
  rn as registerChainKill,
  se as resetBoostActivation,
  W as resetChain,
  Bn as resolveBoss,
  Ln as resolveDeath,
  kn as respawnReadyCue,
  Hn as restartRun,
  cn as scoreAward,
  createArcadeScoreBurst,
  advanceArcadeScoreBurstsInPlace,
  Le as seekerOrientation,
  He as seekerTrailHasRoom,
  Be as seekerTrailSample,
  nn as seekerWarningAllowed,
  de as selectHeroFrame,
  Fe as selectSeekerTarget,
  _e as selectSeekerTargetFromLists,
  vn as setBanner,
  wn as settleRunResult,
  $e as startTerminal,
  terminalFinishAction,
  We as steerSeeker,
  x as syncPreviousPosition,
  Qe as upgradeAvailable,
  en as upgradeKeyIndex,
  he as validWalkerPlacement,
  Fn as visibleLandmarks,
  $ as visualBounds,
  renderBoundsVisible,
  G as worldDistanceAt,
  Cn as wrappedOffset,
};
