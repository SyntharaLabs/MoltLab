(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) Object.assign(root, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function finiteNonNegative(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function formatCounterValue(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '0';
    return number.toLocaleString('en-US', { maximumFractionDigits: 9 });
  }

  function aggregateAgiBurnStats(moltlingRows, runnerScores, walletAddress, chainGlobalBurned) {
    const moltlabByWallet = new Map();
    for (const row of Array.isArray(moltlingRows) ? moltlingRows : []) {
      const owner = String(row?.owner_wallet || '');
      if (!owner.startsWith('mainnet:')) continue;
      const wallet = owner.slice('mainnet:'.length);
      const burned = finiteNonNegative(row?.agi_burned);
      moltlabByWallet.set(wallet, Math.max(moltlabByWallet.get(wallet) || 0, burned));
    }

    const runnerByWallet = new Map();
    for (const score of Array.isArray(runnerScores) ? runnerScores : []) {
      const wallet = String(score?.wallet || '');
      if (!wallet) continue;
      const burned = finiteNonNegative(score?.totalAgiBurned);
      runnerByWallet.set(wallet, Math.max(runnerByWallet.get(wallet) || 0, burned));
    }

    const moltlabBurned = [...moltlabByWallet.values()].reduce((sum, value) => sum + value, 0);
    const runnerBurned = [...runnerByWallet.values()].reduce((sum, value) => sum + value, 0);
    const trackedAppBurned = moltlabBurned + runnerBurned;
    const authoritativeChainBurned = finiteNonNegative(chainGlobalBurned);
    const hasChainTotal = authoritativeChainBurned > 0;
    const wallet = String(walletAddress || '');

    const personalMoltlabBurned = moltlabByWallet.get(wallet) || 0;
    const personalRunnerBurned = runnerByWallet.get(wallet) || 0;

    return {
      // The chain supply delta includes MoltLab and Runner burns, so never add those stores again.
      globalBurned: hasChainTotal ? Math.max(authoritativeChainBurned, trackedAppBurned) : trackedAppBurned,
      globalSource: hasChainTotal ? 'x1-mainnet-supply' : 'app-databases-fallback',
      authoritativeChainBurned,
      trackedAppBurned,
      personalBurned: personalMoltlabBurned + personalRunnerBurned,
      moltlabBurned,
      runnerBurned,
      personalMoltlabBurned,
      personalRunnerBurned,
    };
  }

  function createCounterRefreshController(options) {
    const refresh = options?.refresh;
    if (typeof refresh !== 'function') throw new TypeError('refresh must be a function');

    const documentObj = options.documentObj || (typeof document !== 'undefined' ? document : null);
    const windowObj = options.windowObj || (typeof window !== 'undefined' ? window : null);
    const intervalMs = options.intervalMs || 300_000;
    const setIntervalFn = options.setIntervalFn || setInterval;
    const clearIntervalFn = options.clearIntervalFn || clearInterval;
    let timer = null;
    let inFlight = null;

    function tick() {
      if (documentObj?.hidden) return Promise.resolve(false);
      if (inFlight) return inFlight;
      inFlight = Promise.resolve().then(refresh).finally(() => { inFlight = null; });
      return inFlight;
    }

    const onVisibility = () => documentObj?.hidden ? Promise.resolve(false) : tick();
    const onFocus = () => tick();

    async function start() {
      if (timer !== null) return false;
      documentObj?.addEventListener?.('visibilitychange', onVisibility);
      windowObj?.addEventListener?.('focus', onFocus);
      timer = setIntervalFn(tick, intervalMs);
      await tick();
      return true;
    }

    function stop() {
      if (timer === null) return;
      clearIntervalFn(timer);
      timer = null;
      documentObj?.removeEventListener?.('visibilitychange', onVisibility);
      windowObj?.removeEventListener?.('focus', onFocus);
    }

    return { start, stop, refreshNow: tick };
  }

  return { aggregateAgiBurnStats, createCounterRefreshController, formatCounterValue };
});
