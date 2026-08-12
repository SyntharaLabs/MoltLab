export const DASH_DURATION = 0.18;
export const DASH_POST_SAFETY = 0.08;
export const DASH_MAX_GRANTS = 2;
export const DASH_DROP_KILLS = Object.freeze([7, 20]);
export const DASH_PATH_PADDING = 28;
export const DASH_AIM_ATTENTION = 1.6;

const finite = (value, fallback = 0) => Number.isFinite(value) ? Number(value) : fallback;
const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

export function createDashState(level = 1) {
  return {
    level: Math.max(1, Math.floor(finite(level, 1))),
    charge: 0,
    grants: 0,
    uses: 0,
    drops: 0,
    active: null,
    safetyRemaining: 0,
    attentionRemaining: 0,
    lastDirection: { x: 1, y: 0 },
  };
}

export function resetDashForLevelInPlace(state, level) {
  const fresh = createDashState(level);
  Object.assign(state, fresh);
  return state;
}

export function grantDashInPlace(state) {
  if (!state || state.charge > 0 || state.grants >= DASH_MAX_GRANTS) return false;
  state.charge = 1;
  state.grants += 1;
  state.attentionRemaining = DASH_AIM_ATTENTION;
  return true;
}

export function shouldDropDashPickupInPlace(state, enemiesDestroyed) {
  if (!state || state.drops >= DASH_DROP_KILLS.length) return false;
  const milestone = DASH_DROP_KILLS[state.drops];
  if (Math.max(0, Math.floor(finite(enemiesDestroyed))) < milestone) return false;
  state.drops += 1;
  return true;
}

function normalizedDirection(value, fallback = { x: 1, y: 0 }) {
  const x = finite(value?.x), y = finite(value?.y), length = Math.hypot(x, y);
  if (length > 1e-6) return { x: x / length, y: y / length };
  const fallbackX = finite(fallback?.x, 1), fallbackY = finite(fallback?.y), fallbackLength = Math.hypot(fallbackX, fallbackY);
  return fallbackLength > 1e-6
    ? { x: fallbackX / fallbackLength, y: fallbackY / fallbackLength }
    : { x: 1, y: 0 };
}

export function dashDirection(origin, aim, lastDirection = { x: 1, y: 0 }) {
  if (!origin || !aim) return normalizedDirection(lastDirection);
  return normalizedDirection(
    { x: finite(aim.x) - finite(origin.x), y: finite(aim.y) - finite(origin.y) },
    lastDirection,
  );
}

export function beginDashInPlace(state, player, aim, bounds) {
  if (!state || !player || state.charge !== 1 || state.active) return null;
  const direction = dashDirection(player, aim, state.lastDirection),
    start = { x: finite(player.x), y: finite(player.y) },
    destination = { x: finite(aim?.x, start.x), y: finite(aim?.y, start.y) };
  const safeBounds = {
    left: finite(bounds?.left, Math.min(start.x, destination.x)),
    right: finite(bounds?.right, Math.max(start.x, destination.x)),
    top: finite(bounds?.top, Math.min(start.y, destination.y)),
    bottom: finite(bounds?.bottom, Math.max(start.y, destination.y)),
  };
  const end = {
    x: clamp(destination.x, safeBounds.left, safeBounds.right),
    y: clamp(destination.y, safeBounds.top, safeBounds.bottom),
  };
  state.charge = 0;
  state.uses += 1;
  state.lastDirection = direction;
  state.safetyRemaining = 0;
  state.attentionRemaining = 0;
  state.active = {
    start,
    end,
    direction,
    elapsed: 0,
    duration: DASH_DURATION,
  };
  return state.active;
}

function smoothstep(progress) {
  const t = clamp(progress, 0, 1);
  return t * t * (3 - 2 * t);
}

export function advanceDashInPlace(state, player, dt) {
  const elapsed = Math.max(0, finite(dt));
  if (state) state.attentionRemaining = Math.max(0, finite(state.attentionRemaining) - elapsed);
  if (!state?.active) {
    if (state) state.safetyRemaining = Math.max(0, finite(state.safetyRemaining) - elapsed);
    return false;
  }
  const active = state.active;
  active.elapsed = Math.min(active.duration, active.elapsed + elapsed);
  const progress = smoothstep(active.elapsed / active.duration);
  player.x = active.start.x + (active.end.x - active.start.x) * progress;
  player.y = active.start.y + (active.end.y - active.start.y) * progress;
  if (active.elapsed < active.duration) return true;
  player.x = active.end.x;
  player.y = active.end.y;
  state.active = null;
  state.safetyRemaining = DASH_POST_SAFETY;
  return false;
}

export function dashIsSafe(state) {
  return Boolean(state?.active || finite(state?.safetyRemaining) > 0);
}

function segmentIntersectsAabb(start, end, left, right, top, bottom) {
  let minimum = 0, maximum = 1;
  const dx = end.x - start.x, dy = end.y - start.y;
  for (const [origin, delta, low, high] of [
    [start.x, dx, left, right],
    [start.y, dy, top, bottom],
  ]) {
    if (Math.abs(delta) < 1e-9) {
      if (origin < low || origin > high) return false;
      continue;
    }
    const first = (low - origin) / delta, second = (high - origin) / delta;
    const entry = Math.min(first, second), exit = Math.max(first, second);
    minimum = Math.max(minimum, entry);
    maximum = Math.min(maximum, exit);
    if (minimum > maximum) return false;
  }
  return maximum >= 0 && minimum <= 1;
}

export function dashPathHitsEntity(start, end, entity, padding = DASH_PATH_PADDING) {
  if (!start || !end || !entity) return false;
  const halfWidth = Math.max(1, finite(entity.readableW ?? entity.w, 1)) / 2 + Math.max(0, padding);
  const halfHeight = Math.max(1, finite(entity.readableH ?? entity.h, 1)) / 2 + Math.max(0, padding);
  const x = finite(entity.x), y = finite(entity.y);
  return segmentIntersectsAabb(start, end, x - halfWidth, x + halfWidth, y - halfHeight, y + halfHeight);
}

export function collectDashPathHits(start, end, enemies) {
  if (!Array.isArray(enemies)) return [];
  return enemies.filter((enemy) =>
    enemy &&
    !enemy.dead &&
    !enemy.dashImmune &&
    finite(enemy.hp) > 0 &&
    dashPathHitsEntity(start, end, enemy)
  );
}

export function dashBossDamage(boss) {
  const maximum = Math.max(0, finite(boss?.maxHp));
  if (maximum <= 0 || finite(boss?.hp) <= 0) return 0;
  return Math.min(25, Math.max(8, Math.ceil(maximum * 0.08)));
}
