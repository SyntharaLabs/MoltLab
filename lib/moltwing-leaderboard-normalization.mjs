const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_SCORE = 1_000_000_000_000;
const MAX_LEVEL = 10_000;

export function normalizeLeaderboardSubmission(value) {
  const address = typeof value?.address === "string" ? value.address.trim() : "";
  const score = Number(value?.score);
  const level = Number(value?.level);
  if (!ADDRESS_RE.test(address)) return null;
  if (!Number.isSafeInteger(score) || score < 0 || score > MAX_SCORE) return null;
  if (!Number.isSafeInteger(level) || level < 1 || level > MAX_LEVEL) return null;
  return { address, score, level };
}

export function sortLeaderboard(entries, limit = 10) {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 10)));
  return [...entries]
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.level - a.level ||
        String(a.updatedAt).localeCompare(String(b.updatedAt)) ||
        a.address.localeCompare(b.address),
    )
    .slice(0, safeLimit)
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}
