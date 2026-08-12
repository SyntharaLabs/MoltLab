export const AIM_STICK_SPEED = 440;
export const AIM_DEFAULT_LEAD = 220;

const finite = (value, fallback = 0) => Number.isFinite(value) ? Number(value) : fallback;
const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

function normalizedBounds(bounds) {
  const left = finite(bounds?.left), top = finite(bounds?.top);
  return {
    left,
    right: Math.max(left, finite(bounds?.right, left)),
    top,
    bottom: Math.max(top, finite(bounds?.bottom, top)),
  };
}

export function createAimState(player, bounds) {
  const aim = { x: 0, y: 0, source: "default", active: false };
  return resetAimFromPlayerInPlace(aim, player, bounds);
}

export function resetAimFromPlayerInPlace(aim, player, bounds) {
  const safe = normalizedBounds(bounds);
  aim.x = clamp(finite(player?.x) + AIM_DEFAULT_LEAD, safe.left, safe.right);
  aim.y = clamp(finite(player?.y, (safe.top + safe.bottom) / 2), safe.top, safe.bottom);
  aim.source = "default";
  aim.active = false;
  return aim;
}

export function pointerToWorldAim(pointer, rect, bounds) {
  const safe = normalizedBounds(bounds), width = Math.max(1, finite(rect?.width, 1)), height = Math.max(1, finite(rect?.height, 1));
  const ratioX = clamp((finite(pointer?.clientX) - finite(rect?.left)) / width, 0, 1);
  const ratioY = clamp((finite(pointer?.clientY) - finite(rect?.top)) / height, 0, 1);
  return {
    x: safe.left + ratioX * (safe.right - safe.left),
    y: safe.top + ratioY * (safe.bottom - safe.top),
  };
}

export function advanceAimFromStickInPlace(aim, stick, dt, bounds) {
  const x = finite(stick?.x), y = finite(stick?.y);
  if (Math.hypot(x, y) <= 1e-6) return false;
  const safe = normalizedBounds(bounds), elapsed = Math.max(0, finite(dt));
  aim.x = clamp(finite(aim.x) + x * AIM_STICK_SPEED * elapsed, safe.left, safe.right);
  aim.y = clamp(finite(aim.y) + y * AIM_STICK_SPEED * elapsed, safe.top, safe.bottom);
  aim.source = "controller";
  aim.active = true;
  return true;
}

export function setAimFromPointerInPlace(aim, pointer, rect, bounds) {
  const point = pointerToWorldAim(pointer, rect, bounds);
  aim.x = point.x;
  aim.y = point.y;
  aim.source = "mouse";
  aim.active = true;
  return aim;
}
