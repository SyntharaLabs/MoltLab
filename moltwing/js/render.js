import {
  W as c,
  H as E,
  PRE_BOSS_END as D,

  clamp as m,
  pickupRenderHeight,
  playerArsenalStatus,
  selectHeroFrame as A,
  heroFramePlacement as B,
  heroMuzzleOrigin as H,
  heroThrusterOrigin as W,
  ENEMY_RENDER_SIZES as M,
  enemyEmitterOrigin as _,
  bossEmitterOrigin as U,
  seekerOrientation as z,
  backgroundSelection as F,
  backgroundPlatePlacement as K,

  visibleLandmarks as V,
  landmarkRenderPlacement as G,
  wrappedOffset as Y,
  railActIds as X,
  worldStagesForWave as worldStages,
  worldRailSet as railSet,
  MOTION_SPEEDS as T,
  pixelDeathMosaic as q,
  interpolateScalar as g,
  renderBoundsVisible as renderVisible,
} from "./logic.js?v=arcade-combo-v20";
import { bossWeakPoint } from "./waves.js";
const w = 100,
  Z = E + w,
  I = 2,
  o = {
    ink: "#07051b",
    cyan: "#66f7e8",
    blue: "#4b78d8",
    pink: "#ff476f",
    gold: "#ffd05b",
    white: "#efffff",
    purple: "#8654b8",
  },
  j = {
    core: ["X1X", "#ffd76a", 64],
    signal: ["CORE BURST · +2", "#ff9d58", 106],
    cache: ["WEAPON CACHE · +4", "#66f7e8", 126],
    repair: ["HULL REPAIR · +2", "#72f6de", 112],
    "shield-cell": ["SHIELD · 3 HITS", "#66f7e8", 108],
    dash: ["⚡ DASH CHARGE", "#ffe45b", 120],
    overdrive: ["OVERDRIVE · RAPID FIRE", "#ffd05b", 142],
    trident: ["SPREAD", "#66f7e8", 82],
    seeker: ["MISSILES", "#ffd05b", 84],
    "missile-ammo": ["MISSILES +20", "#ffd05b", 104],
    lance: ["LASER", "#efffff", 70],
  },
  J = 62;
const paleEnemyVisualTypes = new Set(["interceptor", "weaver", "dart", "orb"]),
  enemySilhouettes = new WeakMap(),
  worldStageCache = new Map(),
  backgroundPlateCache = new WeakMap();
const corridorSurfaces = Object.freeze(["ceiling", "floor"]);
function cachedWorldStages(level) {
  const key = Math.max(1, Math.floor(Number(level) || 1));
  if (!worldStageCache.has(key)) worldStageCache.set(key, Object.freeze(worldStages(key)));
  return worldStageCache.get(key);
}
function prepareBackgroundPlateCache(background) {
  let plates = backgroundPlateCache.get(background);
  if (!plates) {
    plates = new Map(Object.entries(background.themes || {}));
    for (const act of background.acts || []) plates.set(act.id, act.plate);
    backgroundPlateCache.set(background, plates);
  }
  return plates;
}
function backgroundPlateFor(background, id) {
  return prepareBackgroundPlateCache(background).get(id);
}
function prepareEnemySilhouettes(assets) {
  prepareBackgroundPlateCache(assets.background);
  for (const visualType of paleEnemyVisualTypes) {
    for (const frame of assets?.enemies?.[visualType] || []) {
      if (enemySilhouettes.has(frame)) continue;
      const silhouette = document.createElement("canvas");
      silhouette.width = frame.naturalWidth || frame.width;
      silhouette.height = frame.naturalHeight || frame.height;
      const context = silhouette.getContext("2d");
      context.drawImage(frame, 0, 0);
      context.globalCompositeOperation = "source-in";
      context.fillStyle = "rgba(7,5,27,.72)";
      context.fillRect(0, 0, silhouette.width, silhouette.height);
      enemySilhouettes.set(frame, silhouette);
    }
  }
}
function O(e) {
  return Math.floor(Math.max(0, e) * 4) & 1;
}
function createDashPickupTexture() {
  const texture = document.createElement("canvas");
  texture.width = 96;
  texture.height = 96;
  const context = texture.getContext("2d"),
    field = context.createRadialGradient(48, 48, 3, 48, 48, 46);
  field.addColorStop(0, "rgba(255,243,154,.62)");
  field.addColorStop(0.24, "rgba(255,228,91,.34)");
  field.addColorStop(0.58, "rgba(255,228,91,.16)");
  field.addColorStop(0.8, "rgba(255,228,91,.07)");
  field.addColorStop(1, "rgba(255,228,91,0)");
  context.fillStyle = field;
  context.beginPath();
  context.arc(48, 48, 46, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "rgba(255,228,91,.88)";
  context.lineWidth = 3;
  context.beginPath();
  context.ellipse(48, 48, 34, 27, 0, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = "#fff39a";
  context.beginPath();
  context.moveTo(51, 20);
  context.lineTo(35, 50);
  context.lineTo(47, 50);
  context.lineTo(40, 76);
  context.lineTo(64, 41);
  context.lineTo(52, 41);
  context.closePath();
  context.fill();
  return texture;
}
const dashPickupTexture = createDashPickupTexture();
function drawDashPickup(context, width, height, age) {
  const pulse = 1 + Math.sin(age * 9) * 0.055,
    drawWidth = width * pulse,
    drawHeight = height * pulse;
  context.save();
  context.drawImage(dashPickupTexture, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  context.strokeStyle = "#ffe45b";
  context.lineWidth = 2;
  for (let index = 0; index < 3; index++) {
    const phase = age * 8 + index * 2.1;
    context.beginPath();
    context.moveTo(Math.cos(phase) * 20, Math.sin(phase) * 15);
    context.lineTo(Math.cos(phase + 0.8) * 31, Math.sin(phase + 0.8) * 24);
    context.stroke();
  }
  context.restore();
}
function drawAimCrosshair(context, aim, dashReady, time, attention = 0) {
  if (!Number.isFinite(aim?.x) || !Number.isFinite(aim?.y)) return;
  const color = dashReady ? "#ffe45b" : "#66f7e8",
    attentionLevel = Math.max(0, Math.min(1, attention / 1.6)),
    attentionPulse = attentionLevel * (0.58 + Math.sin(time * 22) * 0.42),
    radius = 13 + Math.sin(time * 7) * 1.5 + attentionPulse * 4;
  context.save();
  context.translate(aim.x, aim.y);
  if (attentionPulse > 0) {
    context.globalAlpha = 0.12 + attentionPulse * 0.28;
    context.fillStyle = "#ffe45b";
    context.beginPath();
    context.arc(0, 0, radius + 11 + attentionPulse * 7, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 0.5 + attentionPulse * 0.45;
    context.strokeStyle = "#fff39a";
    context.lineWidth = 3;
    context.beginPath();
    context.arc(0, 0, radius + 7 + attentionPulse * 5, 0, Math.PI * 2);
    context.stroke();
  }
  context.rotate(time * 0.45);
  context.globalAlpha = dashReady ? 0.95 : 0.68;
  context.strokeStyle = color;
  context.lineWidth = 2;
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  context.stroke();
  for (let index = 0; index < 4; index++) {
    context.rotate(Math.PI / 2);
    context.beginPath();
    context.moveTo(radius + 4, 0);
    context.lineTo(radius + 12, 0);
    context.stroke();
  }
  context.rotate(-time * 0.45);
  context.fillStyle = dashReady ? "#fff39a" : "#efffff";
  context.fillRect(-2, -2, 4, 4);
  context.restore();
}
function createShieldFieldTexture() {
  const texture = document.createElement("canvas");
  texture.width = 192;
  texture.height = 112;
  const context = texture.getContext("2d");
  context.translate(96, 56);
  context.scale(1, 0.56);
  const field = context.createRadialGradient(0, 0, 10, 0, 0, 92);
  field.addColorStop(0, "rgba(75,120,216,0.025)");
  field.addColorStop(0.42, "rgba(75,170,216,0.055)");
  field.addColorStop(0.68, "rgba(102,247,232,0.18)");
  field.addColorStop(0.82, "rgba(102,247,232,0.11)");
  field.addColorStop(1, "rgba(102,247,232,0)");
  context.fillStyle = field;
  context.beginPath();
  context.arc(0, 0, 92, 0, Math.PI * 2);
  context.fill();
  return texture;
}
const shieldFieldTexture = createShieldFieldTexture();
function createDashPlayerFieldTexture() {
  const texture = document.createElement("canvas");
  texture.width = 192;
  texture.height = 112;
  const context = texture.getContext("2d");
  context.translate(96, 56);
  context.scale(1, 0.56);
  const field = context.createRadialGradient(0, 0, 8, 0, 0, 92);
  field.addColorStop(0, "rgba(255,243,154,.035)");
  field.addColorStop(0.45, "rgba(255,228,91,.08)");
  field.addColorStop(0.7, "rgba(255,228,91,.25)");
  field.addColorStop(0.86, "rgba(255,228,91,.13)");
  field.addColorStop(1, "rgba(255,228,91,0)");
  context.fillStyle = field;
  context.beginPath();
  context.arc(0, 0, 92, 0, Math.PI * 2);
  context.fill();
  return texture;
}
const dashPlayerFieldTexture = createDashPlayerFieldTexture();
function createWeakPointFieldTexture(color) {
  const texture = document.createElement("canvas");
  texture.width = 96;
  texture.height = 96;
  const context = texture.getContext("2d"),
    red = Number.parseInt(color.slice(1, 3), 16),
    green = Number.parseInt(color.slice(3, 5), 16),
    blue = Number.parseInt(color.slice(5, 7), 16),
    field = context.createRadialGradient(48, 48, 2, 48, 48, 46);
  field.addColorStop(0, `rgba(255,255,255,.96)`);
  field.addColorStop(0.13, `rgba(${red},${green},${blue},.9)`);
  field.addColorStop(0.38, `rgba(${red},${green},${blue},.42)`);
  field.addColorStop(0.7, `rgba(${red},${green},${blue},.13)`);
  field.addColorStop(1, `rgba(${red},${green},${blue},0)`);
  context.fillStyle = field;
  context.fillRect(0, 0, 96, 96);
  return texture;
}
const weakPointFieldTextures = new Map(
  ["#66f7e8", "#ffcf66", "#d7a8ff", "#9beeff", "#fff0a8", "#ff9a4a", "#d56ac8", "#ffffff", "#8294ad"]
    .map((color) => [color, createWeakPointFieldTexture(color)]),
);
function weakPointFieldTexture(color) {
  return weakPointFieldTextures.get(color) || weakPointFieldTextures.get("#66f7e8");
}
function Q(e, t, l, a = "#090619", r = 3) {
  (e.beginPath(),
    e.moveTo(...t[0]),
    t.slice(1).forEach((i) => e.lineTo(...i)),
    e.closePath(),
    (e.fillStyle = l),
    e.fill(),
    (e.strokeStyle = a),
    (e.lineWidth = r),
    e.stroke());
}
function drawPlayerProjectile(l, i, s, n) {
  const kind = i.kind || "pulse";
  l.save();
  l.translate(s, n);
  l.rotate(z(i));
  l.lineJoin = "miter";
  if (kind === "missile") {
    Q(
      l,
      [[-17, -3], [-11, -4], [8, -4], [21, 0], [8, 4], [-11, 4], [-17, 3]],
      "#202634",
      "#05060b",
      2,
    );
    Q(l, [[-11, -3], [-5, -9], [1, -4]], "#6f1820", "#05060b", 1.5);
    Q(l, [[-11, 3], [-5, 9], [1, 4]], "#6f1820", "#05060b", 1.5);
    Q(l, [[8, -4], [21, 0], [8, 4]], "#aeb9c4", "#05060b", 1.5);
    l.fillStyle = "#596574";
    l.fillRect(-10, -2, 18, 4);
    l.fillStyle = "#d6e0e5";
    l.fillRect(-6, -1, 11, 1);
    l.fillStyle = "#b8272f";
    l.fillRect(4, -3, 4, 6);
    l.fillStyle = "#05060b";
    l.fillRect(-13, -2, 3, 4);
    Q(l, [[-16, -3], [-31, 0], [-16, 3], [-21, 0]], "#e33e22", "#05060b", 1);
    Q(l, [[-16, -2], [-26, 0], [-16, 2]], "#ffcf55", "#e33e22", 1);
  } else if (kind === "laser") {
    Q(l, [[-18, -3], [10, -3], [21, 0], [10, 3], [-18, 3], [-24, 0]], "#17283b", "#071019", 2);
    l.fillStyle = "#dfffff";
    l.fillRect(-12, -1, 29, 2);
    l.fillStyle = "#4be8f2";
    l.fillRect(-9, -2, 20, 1);
    l.fillStyle = "#2453a6";
    l.fillRect(-28, -2, 6, 4);
    l.fillStyle = "#6946b8";
    l.fillRect(-32, -1, 5, 2);
  } else {
    Q(l, [[-10, -3], [6, -3], [14, 0], [6, 3], [-10, 3], [-15, 0]], "#18364e", "#071019", 2);
    l.fillStyle = "#e9ffff";
    l.fillRect(-5, -1, 15, 2);
    l.fillStyle = "#4be8f2";
    l.fillRect(0, -2, 6, 1);
    l.fillStyle = "#2453a6";
    l.fillRect(-20, -2, 6, 4);
    l.fillStyle = "#6946b8";
    l.fillRect(-23, -1, 4, 2);
  }
  l.restore();
}
function ye(e, t, l, a, r = 14, i = o.white, s = "left") {
  ((e.font = `bold ${r}px ui-monospace,monospace`),
    (e.textAlign = s),
    (e.fillStyle = "#04030b"),
    e.fillText(t, l + 2, a + 2),
    (e.fillStyle = i),
    e.fillText(t, l, a));
}
function R(e, t, l, a, r = 18, i = o.white, s = "left") {
  ((e.font = `900 italic ${r}px Impact,"Arial Black",sans-serif`),
    (e.textAlign = s),
    (e.fillStyle = "#342a78"),
    e.fillText(t, l + 3, a + 3),
    (e.fillStyle = i),
    e.fillText(t, l, a));
}
function S(e, t, l, a, r = 10, i = o.white, s = "left") {
  ((e.font = `900 ${r}px "Arial Black","Trebuchet MS",sans-serif`),
    (e.textAlign = s),
    (e.fillStyle = "#03030c"),
    e.fillText(t, l + 1, a + 1),
    (e.fillStyle = i),
    e.fillText(t, l, a));
}
function u(e, t) {
  return g(e.px, e.x, t);
}
function p(e, t) {
  return g(e.py, e.y, t);
}
const ee = Array.from({ length: 48 }, (e, t) => {
  const l = t >> 4,
    a = t & 23;
  return {
    l,
    i: a,
    xSeed: a * 229 + l * 57,
    y: a * 83 + l * 47,
    size: 1 + l,
    baseAlpha: 0.15 + l * 0.1,
  };
});
function le(e, t = 1) {
  const l = e.ctx,
    a = e.time,
    r = g(e.pWorldDistance, e.worldDistance, t),
    portraitPause = l.canvas?.hasAttribute("data-portrait-camera") === true,
    pauseCenterX = portraitPause ? e.portraitCameraLeft + 320 : c / 2;
  (l.setTransform(I, 0, 0, I, 0, 0),
    l.clearRect(0, 0, c, Z),
    l.save(),
    l.translate(0, w),
    (l.imageSmoothingEnabled = !1),
    e.shake &&
      l.translate(
        Math.sin(a * 91) * e.shake * 0.3,
        Math.cos(a * 73) * e.shake * 0.3,
      ),
    ie(l, e, r));
  for (const i of ee) {
    const { l: s, i: n } = i,
      h = e.reducedMotion
        ? 0.008
        : 0.018 + s * (e.reducedMotion ? 0.004 : 0.014),
      f =
        ((((n * 229 + s * 57 - r * h) % (c + 100)) + c + 100) % (c + 100)) - 40,
      d = ((n * 83 + s * 47) % 390) + 78;
    ((l.globalAlpha = i.baseAlpha),
      (l.fillStyle = "#d9ffff"),
      l.fillRect(f, d, i.size, i.size));
  }
  ((l.globalAlpha = 1),
    e.hazards.forEach((i) => {
      (l.save(),
        l.translate(u(i, t), p(i, t)),
        l.rotate(i.a),
        (l.fillStyle = "#67334e"));
      for (let s = 0; s < 7; s++)
        (l.rotate((Math.PI * 2) / 7), l.fillRect(7, -3, 20, 6));
      ((l.fillStyle = "#c2676c"),
        l.fillRect(-9, -9, 18, 18),
        (l.fillStyle = "#ffd19b"),
        l.fillRect(-3, -3, 6, 6),
        l.restore());
    }),
    e.enemies.forEach((anchor) => {
      if (
        anchor.type === "phase-halo" &&
        anchor.phaseHaloState === "charge" &&
        Number.isFinite(anchor.phaseHaloTarget)
      ) {
        const markerX = u(anchor, t),
          markerY = anchor.phaseHaloTarget,
          pulse = 25 + Math.sin(a * 24) * 3;
        (l.save(),
          (l.globalAlpha = 0.72),
          (l.strokeStyle = o.cyan),
          (l.lineWidth = 2),
          l.beginPath(),
          l.arc(markerX, markerY, pulse, 0, Math.PI * 2),
          l.stroke(),
          (l.fillStyle = o.white),
          l.fillRect(markerX - 9, markerY - 1, 18, 2),
          l.fillRect(markerX - 1, markerY - 9, 2, 18),
          l.restore());
      }
      const target = anchor.type === "warden-anchor" ? anchor.anchorTarget : null;
      if (!target || target.hp <= 0 || anchor.hp <= 0) return;
      const x1 = u(anchor, t),
        y1 = p(anchor, t),
        x2 = u(target, t),
        y2 = p(target, t);
      (l.save(),
        (l.globalAlpha = 0.78),
        (l.strokeStyle = "#342a78"),
        (l.lineWidth = 6),
        l.beginPath(),
        l.moveTo(x1, y1),
        l.lineTo(x2, y2),
        l.stroke(),
        (l.strokeStyle = o.cyan),
        (l.lineWidth = 2),
        l.beginPath(),
        l.moveTo(x1, y1),
        l.lineTo(x2, y2),
        l.stroke(),
        l.restore());
    }),
    e.enemies.forEach((i) => re(l, i, a, e.assets, t)),
    e.boss && fe(l, e.boss, a, e.assets, t),
    e.pickups.forEach((i) => {
      const s = u(i, t),
        n = p(i, t) + Math.sin(i.age * 4) * 4,
        baseLabel = j[i.type] || [i.type.replaceAll("-", " ").toUpperCase(), o.white, 96],
        h = [i.label || baseLabel[0], baseLabel[1], Math.max(baseLabel[2], (i.label || "").length * 7)];
      (l.save(), l.translate(s, n));
      const pickupType = i.type === "missile-ammo" ? "seeker" : i.type,
        f = i.type === "dash" ? null : e.assets.pickups[pickupType] || e.assets.pickups.core,
        d = f?.[O(i.age)],
        baseSize =
          i.type === "core"
            ? 88
            : i.type === "cache"
              ? 76
              : i.type === "repair"
                ? 70
                : i.type === "signal"
                  ? 68
                  : pickupRenderHeight(i.type),
        pulse = i.type === "core" ? 1 + Math.sin(i.age * 5) * 0.045 : 1,
        y = baseSize * pulse,
        x = i.type === "dash" ? y : y * (d.width / d.height);
      i.type === "dash"
        ? drawDashPickup(l, x, y, i.age)
        : l.drawImage(d, -x / 2, -y / 2, x, y);
      l.restore();
      if (i.type !== "core") {
        const [v, b, k] = h,
          P = m(s, k / 2 + 4, c - k / 2 - 4),
          $ = m(n + y / 2 + 15, 14, E - 5);
        S(l, v, P, $, 11, b, "center");
      }
      if (i.type === "core" && i.x < 180) S(l, "◀ X1X", 12, m(n, 18, E - 18), 12, o.gold);
    }),
    e.pbullets.forEach((i) => {
      drawPlayerProjectile(l, i, u(i, t), p(i, t));
    }),
    e.ebullets.forEach((i) => {
      const s = u(i, t),
        n = p(i, t);
      if (i.kind === "void-seed") {
        (l.save(), l.translate(s, n), l.rotate((i.age || 0) * 2.4));
        Q(l, [[0, -10], [9, 0], [0, 10], [-9, 0]], "#5d356f", "#ffbf57", 2);
        ((l.fillStyle = "#fff3bd"), l.fillRect(-2, -2, 4, 4), l.restore());
      } else if (i.kind === "coil-pulse") {
        (l.save(), l.translate(s, n), l.rotate((i.age || 0) * 5));
        Q(l, [[0, -10], [10, 0], [0, 10], [-10, 0]], "#243f72", o.cyan, 2);
        ((l.fillStyle = o.white), l.fillRect(-2, -2, 4, 4), l.restore());
      } else if (i.kind === "rail-slug") {
        (l.save(), l.translate(s, n), (l.fillStyle = "#ffd05b"), l.fillRect(-22, -4, 40, 8));
        ((l.fillStyle = o.white), l.fillRect(-12, -2, 32, 4), l.fillRect(18, -1, 7, 2), l.restore());
      } else if (i.kind === "orbit-blade") {
        (l.save(), l.translate(s, n), l.rotate((i.age || 0) * 8));
        Q(l, [[0, -12], [5, -4], [12, 0], [5, 4], [0, 12], [-5, 4], [-12, 0], [-5, -4]], "#662f71", "#ff72d7", 2);
        ((l.fillStyle = o.white), l.fillRect(-2, -2, 4, 4), l.restore());
      } else {
        ((l.fillStyle = i.color || o.pink), l.beginPath(), l.arc(s, n, i.r || 5, 0, 7), l.fill());
        ((l.fillStyle = "#fff"), l.fillRect(s - 1, n - 1, 2, 2));
      }
    }),
    l.save());
  for (const i of e.movementTrails) {
    const s = m(i.life / i.maxLife, 0, 1);
    ((l.globalAlpha = s * (i.kind === "boost-poof" ? 0.88 : e.reducedMotion ? 0.42 : 0.58)),
      (l.fillStyle = i.color));
    const n = Math.max(1, Math.round(i.s));
    if (i.kind === "missile-smoke") {
      l.save();
      l.translate(Math.round(u(i, t)), Math.round(p(i, t)));
      l.fillRect(-n, -Math.ceil(n / 2), Math.max(2, n * 2), Math.max(2, n));
      l.globalAlpha *= 0.42;
      l.fillStyle = "#eef1f3";
      l.fillRect(-Math.ceil(n * 0.4), -Math.ceil(n * 0.7), Math.max(2, n), Math.max(2, n));
      l.restore();
    } else if (i.kind === "dash-diffuse") {
      l.save();
      l.globalCompositeOperation = "lighter";
      l.translate(Math.round(u(i, t)), Math.round(p(i, t)));
      l.globalAlpha *= 0.48;
      l.fillRect(-Math.ceil(n * 2.4), -Math.ceil(n * 0.7), Math.max(2, Math.ceil(n * 4.8)), Math.max(2, Math.ceil(n * 1.4)));
      l.globalAlpha *= 0.55;
      l.fillStyle = "#fff7b8";
      l.fillRect(-Math.ceil(n * 1.7), -Math.ceil(n * 0.55), Math.max(2, Math.ceil(n * 3.4)), Math.max(2, Math.ceil(n * 1.1)));
      l.globalAlpha *= 0.7;
      l.fillStyle = "#fffde0";
      l.fillRect(-Math.ceil(n * 0.9), -Math.ceil(n * 0.28), Math.max(2, Math.ceil(n * 1.8)), Math.max(2, Math.ceil(n * 0.56)));
      l.restore();
    } else if (i.kind === "dash-electric") {
      l.save();
      l.translate(Math.round(u(i, t)), Math.round(p(i, t)));
      l.rotate((i.x * 0.07 + i.y * 0.11) % Math.PI);
      l.fillRect(-n * 2, -1, n * 4, 2);
      l.fillStyle = "#fff39a";
      l.fillRect(-1, -n, 2, n * 2);
      l.restore();
    } else if (i.kind === "boost-poof") {
      l.fillRect(Math.round(u(i, t) - n), Math.round(p(i, t) - n / 2), n, n);
      l.globalAlpha *= 0.55;
      l.fillRect(Math.round(u(i, t) - n - 2), Math.round(p(i, t) - 1), 2, 2);
    } else
      l.fillRect(
        Math.round(u(i, t) - n * 1.7),
        Math.round(p(i, t) - n / 2),
        Math.round(n * 1.9),
        n,
      );
  }
  (l.restore(),
    e.particles.forEach((i) => {
      l.globalAlpha = m(i.life * 2, 0, 1);
      l.fillStyle = i.color;
      if (i.kind === "machine-part") {
        l.save();
        l.translate(u(i, t), p(i, t));
        l.rotate(i.angle || 0);
        const size = Math.max(2, i.s || 3);
        if (i.part === "gear") {
          l.fillRect(-size, -2, size * 2, 4);
          l.fillRect(-2, -size, 4, size * 2);
          l.fillStyle = "#202a36";
          l.fillRect(-1, -1, 2, 2);
        } else if (i.part === "plate") {
          l.fillRect(-size, -Math.ceil(size * 0.55), size * 2, Math.ceil(size * 1.1));
          l.fillStyle = "#fff39a";
          l.fillRect(-size * 0.55, -1, size * 1.1, 2);
        } else {
          l.fillRect(-size * 1.5, -2, size * 3, 4);
          l.fillStyle = "#d8e0e7";
          l.fillRect(-size, -1, size * 2, 2);
        }
        l.restore();
      } else if (i.kind === "debris") {
        l.save();
        l.translate(u(i, t), p(i, t));
        l.rotate(i.life * 8);
        l.fillRect(-i.s, -1, i.s * 2, 2);
        l.restore();
      } else l.fillRect(u(i, t), p(i, t), i.s, i.s);
    }),
    (l.globalAlpha = 1),
    e.scoreBursts.forEach((burst) => {
      const progress = m(burst.age / burst.life, 0, 1);
      l.globalAlpha = 1 - progress;
      R(
        l,
        burst.text,
        Math.round(burst.x),
        Math.round(burst.y),
        burst.emphasized ? 15 : 11,
        burst.emphasized ? o.gold : o.white,
        "center",
      );
    }),
    (l.globalAlpha = 1),
    (!e.terminal ||
      (e.terminal.kind !== "gameover" && e.terminal.kind !== "life-lost") ||
      e.deathElapsed < 0.07) &&
      (se(l, e.player, a, t), ne(l, e.player, a, e.assets, e.muzzle, t, e.dash?.charge > 0)));
  e.started &&
    e.status === "playing" &&
    !e.mobileDirectDash &&
    e.aim && drawAimCrosshair(l, e.aim, e.dash?.charge > 0, a, e.dash?.attentionRemaining || 0);
  for (const i of e.deathChunks)
    ((l.globalAlpha = m(i.life * 2, 0, 1)),
      (l.fillStyle = i.color),
      l.fillRect(i.x, i.y, i.w, i.h));
  if (
    ((l.globalAlpha = 1),
    e.terminal?.kind === "gameover" && e.deathElapsed > 0.72)
  ) {
    const i = q(e.deathElapsed);
    l.fillStyle = `rgba(0,0,0,${i})`;
    const s = 16;
    for (let n = 0; n < E; n += s)
      for (let h = 0; h < c; h += s)
        (((h / s) * 13 + (n / s) * 7) | 0) % 5 < i * 5 &&
          l.fillRect(h, n, s, s);
  }
  (he(l, e),
    e.objective?.status === "active" &&
      S(
        l,
        `OBJECTIVE // ${e.objective.text}  ${e.objective.progress}/${e.objective.goal} · ${Math.ceil(e.objective.remaining)}S`,
        18,
        116,
        10,
        o.cyan,
      ),
    e.x1xStreak?.count > 1 &&
      S(l, `X1X STREAK ×${e.x1xStreak.count}`, 942, 116, 11, o.gold, "right"),
    e.player?.weaponBoostTime > 0 &&
      S(
        l,
        `${weaponName(e.player.weaponBoost)} SURGE ${e.player.weaponBoostTime.toFixed(1)}S`,
        942,
        132,
        10,
        o.white,
        "right",
      ),
    e.tutorial > 0 &&
      ((l.globalAlpha = m(e.tutorial, 0, 1)),
      S(
        l,
        "MOVE  ·  FIRE  ·  BOOST  //  30 CORES = 10× WAVE SCORE!",
        c / 2,
        128,
        10,
        o.white,
        "center",
      ),
      (l.globalAlpha = 1)),
    e.banner > 0 &&
      ((l.globalAlpha = m(e.banner * 1.3, 0, 1)),
      R(l, e.bannerText, c / 2, 166, 17, o.gold, "center"),
      (l.globalAlpha = 1)),
    te(l, e),
    e.paused &&
      ((l.fillStyle = "#03020ddd"),
      l.fillRect(0, 0, c, E),
      R(l, "PAUSED", pauseCenterX, 250, portraitPause ? 52 : 42, o.white, "center"),
      S(
        l,
        "TAP SCREEN OR PAUSE TO RESUME · P / ESC",
        pauseCenterX,
        282,
        portraitPause ? 16 : 11,
        o.cyan,
        "center",
      )),
    e.flash &&
      ((l.globalAlpha = e.flash),
      (l.fillStyle = "#fff"),
      l.fillRect(0, 0, c, E),
      (l.globalAlpha = 1)),
    l.restore());
}
function te(e, t) {
  const l = t.announcement;
  if (!l?.remaining) return;
  const a = l.duration - l.remaining,
    r = m(a / 0.18, 0, 1),
    i = m(l.remaining / 0.32, 0, 1),
    s = Math.min(r, i),
    n = l.title === "BOSS BATTLE \u26A1",
    portraitAnnouncement = e.canvas?.hasAttribute("data-portrait-camera") === true,
    announcementCenterX = portraitAnnouncement ? t.portraitCameraLeft + 320 : c / 2,
    waveMission = l.kind === "wave-ready",
    h = t.reducedMotion ? 1 : 0.94 + 0.06 * m(a / 0.22, 0, 1);
  (e.save(),
    (e.globalAlpha = s),
    e.translate(announcementCenterX, 235),
    e.scale(h, h),
    R(e, l.title, 0, 0, n ? 48 : 52, n ? o.pink : o.gold, "center"),
    waveMission && portraitAnnouncement
      ? (S(e, "BONUS: COLLECT 30 X1X CORES", 0, 30, 14, o.white, "center"),
        S(e, "10× WAVE SCORE!", 0, 49, 14, o.white, "center"))
      : S(e, l.subtitle, 0, 30, 16, n ? o.gold : o.white, "center"),
    e.restore());
}
function ie(e, t, l) {
  const level = t.progression?.level || 1,
    campaignTime = level > 1
      ? (t.progression.sceneTime ?? t.progression.levelTime)
      : t.time,
    campaignDistance = l,
    a = F(campaignTime),
    stages = cachedWorldStages(level),
    i = (slot, n) => {
      const plate = backgroundPlateFor(t.assets.background, stages[slot]);
      if (!plate || n <= 0) return;
      const f = K(slot, campaignTime, t.reducedMotion);
      ((e.globalAlpha = n), e.drawImage(plate, f.x, f.y, f.width, f.height));
    };
  (i(a.previous, a.act === a.previous ? 1 : 1 - a.mix),
    a.act !== a.previous && i(a.act, a.mix),
    (e.globalAlpha = 1),
    (e.fillStyle = "rgba(2,7,18,.11)"),
    e.fillRect(0, 0, c, E));
  for (const a of V(campaignDistance, c, t.reducedMotion ? 0.62 : T.landmark))
    oe(e, a, t.assets.landmarks);
  ae(e, t, campaignDistance, campaignTime, level);
}
function ae(e, t, l, campaignTime = t.time, level = 1) {
  const a = X(campaignTime, level),
    r = t.reducedMotion ? 0.62 : T.rail,
    i = (s, n) => {
      if (n <= 0) return;
      for (const h of corridorSurfaces) {
        const f = t.assets.corridor[`${s}-${h}`];
        if (!f) continue;
        const d = Math.min(h === "ceiling" ? 105 : 96, f.height * 0.72),
          y = (d * f.width) / f.height,
          x = Y(l, y, r),
          v = h === "ceiling" ? 0 : E - d;
        e.globalAlpha = n;
        for (let b = x; b < c; b += y) e.drawImage(f, b, v, y, d);
      }
    };
  (i(a.previous, a.current === a.previous ? 1 : 1 - a.mix),
    a.current !== a.previous && i(a.current, a.mix),
    (e.globalAlpha = 1));
}
function oe(e, t, l) {
  const a = l[t.id],
    r = G(t.id);
  !a ||
    !r ||
    (e.save(),
    (e.globalAlpha = 0.96),
    e.drawImage(a, t.x - r.width / 2, r.y, r.width, r.height),
    e.restore());
}
function se(e, t, l, a) {
  if (!t || Math.hypot(t.vx || 0, t.vy || 0) < 24) return;
  const r = A({ time: l, verticalIntentTime: t.verticalIntentTime, vy: t.vy }),
    i = W(r, { x: u(t, a), y: p(t, a) }),
    s = m(Math.hypot(t.vx, t.vy) / 420, 0, 1),
    n = Math.round(7 + s * 10 + (t.boosting ? 13 : 0)),
    h = Math.floor(l * 18) % 3,
    f = Math.round(i.x),
    d = Math.round(i.y),
    v = n + (h === 1 ? 2 : 0);
  (e.save(),
    (e.globalAlpha = t.boosting ? 0.96 : 0.76),
    (e.fillStyle = "#6552c9"),
    e.beginPath(),
    e.moveTo(f, d - 4),
    e.lineTo(f - Math.round(v * 0.58), d - 4),
    e.lineTo(f - v, d),
    e.lineTo(f - Math.round(v * 0.58), d + 4),
    e.lineTo(f, d + 4),
    e.fill(),
    (e.fillStyle = "#45dbea"),
    e.beginPath(),
    e.moveTo(f, d - 3),
    e.lineTo(f - Math.round(v * 0.72), d),
    e.lineTo(f, d + 3),
    e.fill(),
    (e.fillStyle = "#d8fff2"),
    e.beginPath(),
    e.moveTo(f, d - 1),
    e.lineTo(f - Math.round(v * 0.42) - (h === 2 ? 2 : 0), d),
    e.lineTo(f, d + 1),
    e.fill(),
    e.restore());
}
function ne(e, t, l, a, r = 0, i = 1, dashReady = false) {
  (e.save(),
    e.translate(u(t, i) - (t.boostKick || 0) * 3, p(t, i)),
    t.inv > 0 && Math.floor(l * 14) % 2 && (e.globalAlpha = 0.25));
  const s = A({ time: l, verticalIntentTime: t.verticalIntentTime, vy: t.vy }),
    n = a.hero[s],
    h = B(s);
  if (dashReady) {
    const dashPulse = 1 + Math.sin(l * 6.4) * 0.035;
    e.save();
    e.globalCompositeOperation = "lighter";
    e.globalAlpha = 0.92;
    e.drawImage(dashPlayerFieldTexture, -96 * dashPulse, -56 * dashPulse, 192 * dashPulse, 112 * dashPulse);
    e.strokeStyle = "#ffe45b";
    e.lineWidth = 2;
    e.globalAlpha = 0.78;
    for (let arc = 0; arc < 4; arc++) {
      const angle = l * 1.7 + arc * Math.PI / 2,
        arcX = Math.cos(angle) * 76,
        arcY = Math.sin(angle) * 42;
      e.beginPath();
      e.moveTo(arcX, arcY);
      e.lineTo(arcX + Math.cos(angle + 0.8) * 12, arcY + Math.sin(angle + 0.8) * 8);
      e.stroke();
    }
    e.restore();
    e.globalAlpha = t.inv > 0 && Math.floor(l * 14) % 2 ? 0.25 : 1;
  }
  if (t.shieldHits > 0 || t.shieldCell) {
    const shieldHits = Math.max(1, t.shieldHits || 0),
      shieldPulse = 1 + Math.sin(l * 4.2) * 0.025;
    e.save();
    e.globalCompositeOperation = "lighter";
    e.globalAlpha = 0.82 + shieldHits * 0.04;
    e.drawImage(shieldFieldTexture, -96 * shieldPulse, -56 * shieldPulse, 192 * shieldPulse, 112 * shieldPulse);
    e.globalAlpha = 0.24;
    e.drawImage(shieldFieldTexture, -101, -59, 202, 118);
    for (let shieldWisp = 0; shieldWisp < 9; shieldWisp++) {
      const wispAngle = l * (0.28 + (shieldWisp % 3) * 0.035) + shieldWisp * 2.399,
        wispX = Math.cos(wispAngle) * (77 + Math.sin(l * 2.1 + shieldWisp) * 3),
        wispY = Math.sin(wispAngle) * (43 + Math.cos(l * 1.7 + shieldWisp) * 2),
        wispSize = 13 + 4 * Math.sin(l * 3.3 + shieldWisp * 1.8) ** 2;
      e.globalAlpha = 0.18 + 0.2 * Math.sin(l * 4.6 + shieldWisp * 1.3) ** 2;
      e.drawImage(shieldFieldTexture, wispX - wispSize, wispY - wispSize * 0.58, wispSize * 2, wispSize * 1.16);
    }
    for (let shieldMote = 0; shieldMote < shieldHits; shieldMote++) {
      const moteAngle = -Math.PI / 2 + (shieldMote - (shieldHits - 1) / 2) * 0.16 + Math.sin(l * 2.8) * 0.025;
      const moteX = Math.cos(moteAngle) * 75,
        moteY = Math.sin(moteAngle) * 43;
      e.globalAlpha = 0.72 + 0.2 * Math.sin(l * 7 + shieldMote * 2.3) ** 2;
      e.drawImage(shieldFieldTexture, moteX - 7, moteY - 4, 14, 8);
    }
    e.restore();
    e.globalAlpha = t.inv > 0 && Math.floor(l * 14) % 2 ? 0.25 : 1;
  }
  if ((e.drawImage(n, h.dx, h.dy, h.width, h.height), r > 0)) {
    const f = H(s, { x: 0, y: 0 }),
      d = m(r / 0.045, 0, 1);
    ((e.globalAlpha = d),
      (e.fillStyle = o.white),
      e.fillRect(f.x - 2, f.y - 3, 7, 6),
      (e.fillStyle = o.cyan),
      e.fillRect(f.x + 1, f.y - 1, 7, 2));
  }
  if (t.heat > 0.02 || t.overheated) {
    const heatColor = t.overheated ? o.pink : t.heat > 0.72 ? o.gold : o.cyan;
    ((e.globalAlpha = t.overheated ? 0.72 + Math.sin(l * 24) * 0.22 : 0.9),
      (e.fillStyle = "#24172f"),
      e.fillRect(-18, 24, 36, 5),
      (e.fillStyle = heatColor),
      e.fillRect(-18, 24, 36 * m(t.heat, 0, 1), 5),
      (e.fillStyle = o.white),
      e.fillRect(-18, 24, 36 * m(t.heat, 0, 1), 1));
  }
  e.restore();
}
function re(e, t, l, a, r = 1) {
  const visualType = t.visualType || t.type,
    i = (t.recoil || 0) * m((t.flash || 0) / 0.09, 0, 1),
    renderX = u(t, r) + i,
    renderY = p(t, r),
    s = visualType === "rammer" ? "dart" : visualType,
    f = M[t.type] || M[s];
  if (!renderVisible(renderX, renderY, f[0], f[1])) return;
  e.save();
  (e.translate(renderX, renderY), t.flash && (e.globalAlpha = 0.62));
  const
    n = a.enemies[visualType] || a.enemies[s],
    frameIndex =
      t.type === "phase-halo"
        ? t.phaseHaloState === "charge"
          ? 1
          : 0
        : t.type === "fork-hunter"
          ? t.forkState === "brace"
            ? 1
            : 0
          : t.type === "null-sower"
            ? t.charge > 0
              ? 1
              : 0
            : t.type === "warden-anchor"
              ? t.anchorTarget
                ? 1
                : 0
              : t.type === "x1x-leech"
                ? t.carryingCore
                  ? 1
                  : 0
                : Math.floor((t.age || l) * 4) % 2,
    h = n[frameIndex];
  const enemySilhouette = paleEnemyVisualTypes.has(visualType) && enemySilhouettes.get(h);
  if (enemySilhouette)
    e.drawImage(enemySilhouette, -f[0] / 2, -f[1] / 2 + 2, ...f);
  if ((e.drawImage(h, -f[0] / 2, -f[1] / 2, ...f), t.telegraph > 0)) {
    const d = _({ ...t, x: 0, y: 0 });
    ((e.globalAlpha = 0.75 + 0.25 * Math.sin(l * 24)),
      (e.fillStyle = ["rift-manta", "phase-halo"].includes(t.type) ? o.cyan : "#ffd05b"),
      e.fillRect(d.x - 3, d.y - 3, 6, 6),
      e.fillRect(d.x - 8, d.y - 1, 4, 2));
  }
  if (
    ((e.globalAlpha = 1),
    t.hitArcRemaining > 0 &&
      ((e.fillStyle = o.white),
      e.fillRect(-4, -f[1] * 0.22, 3, 1),
      (e.fillStyle = o.cyan),
      e.fillRect(1, -f[1] * 0.08, 2, 3),
      e.fillRect(-2, f[1] * 0.15, 3, 1)),
    t.damageTier > 0)
  ) {
    const d = (l * 17 + (t.age || 0) * 11) | 0;
    ((e.fillStyle = d % 2 ? o.cyan : o.white),
      e.fillRect(-f[0] * 0.2 + (d % 7), f[1] * 0.18, 2, 2),
      t.damageTier > 1 && e.fillRect(f[0] * 0.14 - (d % 5), -f[1] * 0.2, 1, 2));
  }
  e.restore();
}
function fe(e, t, l, a, r = 1) {
  (e.save(), e.translate(u(t, r), p(t, r)), t.flash && (e.globalAlpha = 0.4));
  const i = t.id ? a.waveBosses[t.id] : a.boss,
    s = i[t.phase - 1],
    n = t.renderWidth || 300,
    h = Math.round((n * s.height) / s.width);
  e.drawImage(s, -n / 2, -h / 2, n, h);
  const weak = bossWeakPoint(t.id || "exit-warden", t.phase, t.age, t),
    weakX = weak.x - t.x,
    weakY = weak.y - t.y,
    weakPulse = 1 + Math.sin(l * 5.5) * 0.07,
    weakField = weakPointFieldTexture(t.weakFlash > 0 ? "#ffffff" : weak.color);
  e.save();
  e.globalCompositeOperation = "lighter";
  e.globalAlpha = t.weakFlash > 0 ? 0.95 : 0.72;
  const fieldSize = weak.radius * 4.7 * weakPulse;
  e.drawImage(weakField, weakX - fieldSize / 2, weakY - fieldSize / 2, fieldSize, fieldSize);
  e.globalAlpha = t.weakFlash > 0 ? 0.52 : 0.25;
  e.drawImage(weakField, weakX - fieldSize * 0.64, weakY - fieldSize * 0.64, fieldSize * 1.28, fieldSize * 1.28);
  for (let wisp = 0; wisp < 4; wisp++) {
    const angle = l * (0.46 + wisp * 0.025) + wisp * Math.PI * 0.5,
      distance = weak.radius * (0.72 + 0.08 * Math.sin(l * 2.4 + wisp)),
      size = weak.radius * (0.72 + 0.12 * Math.sin(l * 3.1 + wisp) ** 2);
    e.globalAlpha = 0.12 + 0.11 * Math.sin(l * 4.2 + wisp * 1.7) ** 2;
    e.drawImage(
      weakField,
      weakX + Math.cos(angle) * distance - size / 2,
      weakY + Math.sin(angle) * distance - size / 2,
      size,
      size,
    );
  }
  e.restore();
  if (t.telegraph > 0) {
    const f = Array.isArray(t.emitter)
        ? { x: t.emitter[0], y: t.emitter[1] }
        : U({ ...t, x: 0, y: 0 }),
      d = 1 + Math.sin(l * 26) * 0.15;
    ((e.globalAlpha = 0.7 + 0.25 * Math.sin(l * 22)),
      (e.strokeStyle =
        t.phase === 2 ? o.gold : t.phase === 3 ? o.pink : o.cyan),
      (e.lineWidth = 3),
      e.beginPath(),
      e.arc(f.x, f.y, (t.phase === 1 ? 10 : 13) * d, 0, Math.PI * 2),
      e.stroke(),
      t.phase > 1 &&
        ((e.globalAlpha *= 0.65),
        e.beginPath(),
        e.arc(f.x, f.y, 19 * d, 0, Math.PI * 2),
        e.stroke()),
      (e.fillStyle = o.white),
      e.fillRect(f.x - 2, f.y - 2, 4, 4));
  }
  e.restore();
}
const ce = "STAGE";
function me(e) {
  return e ? "READY" : "NEXT";
}
function L(e, t, l, a, r, i = o.cyan) {
  Q(
    e,
    [
      [t + 10, l],
      [t + a, l],
      [t + a, l + r - 10],
      [t + a - 10, l + r],
      [t, l + r],
      [t, l + 10],
    ],
    "#070817e8",
    i,
    2,
  );
}
function he(e, t) {
  const l = t.player,
    i = t.hullFlash ? Math.sin(t.time * 110) * 2 : 0,
    x1xCollected = String(t.x1xLevel?.collected || 0),
    x1xGoal = t.x1xLevel?.threshold || 30;
  (e.save(),
    e.translate(0, -w),
    (e.fillStyle = "#070716"),
    e.fillRect(0, 0, c, w),
    (e.fillStyle = "#111127"),
    e.fillRect(0, 0, c, 4),
    (e.fillStyle = o.pink),
    e.fillRect(0, 4, c, 2),
    S(e, "SCORE", 18, 20, 12, o.cyan),
    R(e, String(t.score).padStart(7, "0"), 18, 50, 29),
    S(
      e,
      `BEST ${Number(t.bestScore || 0).toLocaleString()}`,
      18,
      72,
      10,
      o.cyan,
    ));
  (e.save(),
    e.translate(i, 0),
    L(e, 214, 14, 346, 70, t.hullFlash ? o.white : o.pink),
    R(e, "MOLT HULL", 232, 42, 18, t.hullFlash ? o.white : o.pink),
    S(e, `${l.hp}/${l.maxHp}`, 542, 38, 10, o.white, "right"),
    (e.fillStyle = "#251631"),
    e.fillRect(232, 53, 310, 22));
  for (let y = 0; y < l.maxHp; y++)
    ((e.fillStyle = y < l.hp ? (t.hullFlash ? o.white : o.pink) : "#3a2143"),
      e.fillRect(237 + y * 61, 58, 53, 12),
      y < l.hp &&
        ((e.fillStyle = "#ff9aaf"), e.fillRect(241 + y * 61, 60, 45, 3)));
  e.restore();
  R(e, `WAVE ${t.progression?.level || 1}`, 585, 49, 25, o.white);
  if (t.boss)
    S(e, `BOSS · ${t.boss.name || "EXIT WARDEN"}`, 585, 20, 11, o.gold);
  (e.save(),
    (e.imageSmoothingEnabled = true),
    e.drawImage(t.assets.ui.x1xHud, 585, 51, 42, 42),
    e.restore(),
    R(e, x1xCollected, 637, 85, 32, o.gold),
    R(e, `/ ${x1xGoal}`, 688, 82, 18, o.white),
    S(e, "CORES", 744, 81, 10, o.cyan));
  const f = l.boosting
    ? o.gold
    : l.boostEnergy <= 0.01 || l.boostCooldown > 0
      ? o.purple
      : o.cyan;
  const arsenal = playerArsenalStatus(l),
    missileColor = arsenal.missiles ? "#55f58a" : "#ff476f",
    lifeColor = l.lives <= 1 ? o.pink : o.gold;
  (S(e, "BOOST", 18, 92, 10, f),
    (e.fillStyle = "#251631"),
    e.fillRect(62, 84, 132, 8),
    (e.fillStyle = f),
    e.fillRect(64, 86, 128 * m(l.boostEnergy, 0, 1), 4),
    L(e, 810, 14, 150, 70, o.cyan),
    S(e, "ACTIVE", 820, 27, 8, o.cyan),
    S(e, "SHIPS", 900, 24, 10, lifeColor),
    R(e, `×${l.lives}`, 950, 48, 24, lifeColor, "right"),
    R(e, arsenal.primary, 820, 45, 14, arsenal.boosted ? o.gold : o.white),
    S(e, `OWNED ${arsenal.owned.join(" · ")}`, 820, 59, 7, o.white),
    (e.fillStyle = missileColor),
    e.beginPath(),
    e.arc(826, 72, 6, 0, Math.PI * 2),
    e.fill(),
    S(
      e,
      arsenal.missiles
        ? `MISSILES ×${arsenal.missileAmmo}`
        : arsenal.missileOwned
          ? "MISSILES EMPTY"
          : "MISSILES LOCKED",
      838,
      76,
      8,
      missileColor,
    ));
  const dashReady = t.dash?.charge > 0,
    dashColor = dashReady ? "#ffe45b" : o.purple;
  (L(e, 968, 14, 154, 70, dashColor),
    S(e, dashReady ? "DASH READY" : "DASH EMPTY", 980, 43, 12, dashColor),
    S(e, dashReady ? "Y / F" : "COLLECT ⚡", 980, 67, 9, dashReady ? "#fff39a" : o.white));
  const d = t.boss ? m(t.boss.hp / t.boss.maxHp, 0, 1) : m(t.time / D, 0, 1);
  ((e.fillStyle = "#24172f"),
    e.fillRect(0, 94, c, 6),
    (e.fillStyle = t.boss ? (t.boss.phase === 3 ? o.pink : o.gold) : o.cyan),
    e.fillRect(0, 94, c * d, 6),
    e.restore());
}
export { O as pickupFrameIndex, prepareEnemySilhouettes, le as render };
