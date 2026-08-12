const COMMON_REFRESH_RATES = [30, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240];

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function measuredRefresh(samples, count) {
  if (count < 1) return { hz: 60, intervalMs: 1000 / 60 };
  const ordered = new Array(count);
  for (let index = 0; index < count; index++) ordered[index] = samples[index];
  ordered.sort((left, right) => left - right);
  const middle = count >> 1;
  const intervalMs = count & 1
    ? ordered[middle]
    : (ordered[middle - 1] + ordered[middle]) / 2;
  const rawHz = 1000 / intervalMs;
  let hz = Math.round(rawHz * 10) / 10;
  let nearest = COMMON_REFRESH_RATES[0];
  for (const candidate of COMMON_REFRESH_RATES) {
    if (Math.abs(candidate - rawHz) < Math.abs(nearest - rawHz)) nearest = candidate;
  }
  if (Math.abs(nearest - rawHz) / nearest <= 0.04) hz = nearest;
  return { hz, intervalMs: 1000 / hz };
}

function createRefreshTracker(capacity = 120) {
  const safeCapacity = Math.max(30, Math.floor(Number(capacity) || 120));
  return {
    samples: new Float32Array(safeCapacity),
    index: 0,
    count: 0,
    accepted: 0,
    hz: 60,
    intervalMs: 1000 / 60,
  };
}

function observeRefreshFrameInPlace(tracker, deltaMs) {
  const interval = Number(deltaMs);
  if (!tracker?.samples || !Number.isFinite(interval) || interval < 3.5 || interval > 40) return tracker;
  tracker.samples[tracker.index] = interval;
  tracker.index = (tracker.index + 1) % tracker.samples.length;
  tracker.count = Math.min(tracker.count + 1, tracker.samples.length);
  tracker.accepted += 1;
  if (tracker.count >= 30 && (tracker.accepted === 30 || tracker.accepted % 15 === 0)) {
    const estimate = measuredRefresh(tracker.samples, tracker.count);
    tracker.hz = estimate.hz;
    tracker.intervalMs = estimate.intervalMs;
  }
  return tracker;
}

function cadenceRenderAlpha(accumulatorSeconds, fixedStepSeconds, refreshHz) {
  const step = Number(fixedStepSeconds);
  const accumulator = Number(accumulatorSeconds);
  if (!Number.isFinite(step) || step <= 0 || !Number.isFinite(accumulator)) return 0;
  const base = clamp(accumulator / step, 0, 1);
  const hz = Number(refreshHz);
  if (!Number.isFinite(hz) || hz <= 0) return base;
  const fixedHz = 1 / step;
  return Math.abs(hz - fixedHz) / fixedHz <= 0.01 ? 1 : base;
}

export {
  createRefreshTracker,
  observeRefreshFrameInPlace,
  cadenceRenderAlpha,
};
