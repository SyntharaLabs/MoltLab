const APPROVED_PRODUCTION_ORIGINS = new Set([
  "https://moltwing.vercel.app",
  "https://moltlab.vercel.app",
]);

export function liveRewardsEnabled(root = window) {
  const capability = root.__MOLTWING_RUNTIME__;
  const origin = root.location?.origin;
  return capability?.liveRewards === true
    && APPROVED_PRODUCTION_ORIGINS.has(origin)
    && capability?.productionOrigin === origin;
}

function privateLocalOrigin(origin) {
  let url;
  try { url = new URL(origin); } catch { return false; }
  if (url.protocol !== "http:") return false;
  const host = url.hostname;
  if (["localhost", "127.0.0.1", "::1"].includes(host)) return true;
  if (/^10(?:\.\d{1,3}){3}$/.test(host)) return true;
  if (/^192\.168(?:\.\d{1,3}){2}$/.test(host)) return true;
  const private172 = host.match(/^172\.(\d{1,3})(?:\.\d{1,3}){2}$/);
  return Boolean(private172 && Number(private172[1]) >= 16 && Number(private172[1]) <= 31);
}

export function localRegularRewardsEnabled(root = window) {
  const capability = root.__MOLTWING_RUNTIME__;
  const params = new URLSearchParams(root.location?.search || "");
  return capability?.liveRewards === true
    && capability?.localRegularRewards === true
    && params.get("regularRewards") === "1"
    && privateLocalOrigin(root.location?.origin);
}

export async function bootstrapRewardIntegration(
  root = window,
  importer = (path) => import(path),
) {
  const doc = root.document || globalThis.document;
  if (localRegularRewardsEnabled(root)) {
    const rewardModule = await importer("./reward.js");
    return {
      reward: rewardModule.mountRewardUI(doc, root),
      bonus: null,
    };
  }

  if (!liveRewardsEnabled(root)) return { reward: null, bonus: null };

  const rewardModule = await importer("./reward.js");
  const reward = rewardModule.mountRewardUI(doc, root);
  const continueModule = await importer("./continue.js");
  continueModule.mountContinueUI(doc, root);
  return { reward, bonus: null };
}

if (typeof window !== "undefined") void bootstrapRewardIntegration(window);
