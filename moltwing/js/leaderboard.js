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

export function shortLeaderboardAddress(address) {
  const value = String(address || "");
  return value.length > 12 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value;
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

function renderRows(doc, list, entries, ownAddress) {
  list.replaceChildren();
  for (const entry of entries) {
    const row = doc.createElement("li"),
      rank = doc.createElement("b"),
      address = doc.createElement("span"),
      score = doc.createElement("strong");
    rank.textContent = `#${entry.rank}`;
    address.textContent = shortLeaderboardAddress(entry.address);
    address.title = entry.address;
    score.textContent = Number(entry.score).toLocaleString();
    row.classList.toggle("is-player", entry.address === ownAddress);
    row.append(rank, address, score);
    list.append(row);
  }
}

export function mountLeaderboardUI(doc = document, root = window, fetchImpl = fetch) {
  const shell = doc.querySelector("#global-leaderboard"),
    list = doc.querySelector("#leaderboard-list"),
    status = doc.querySelector("#leaderboard-status");
  if (!shell || !list || !status) return null;
  let latestScore = -1;
  const walletAddress = () => {
    const state = root.__moltwingWallet?.getState?.();
    return state?.runAddress || state?.address || "";
  };
  async function refresh() {
    try {
      const response = await fetchImpl("/api/leaderboard?limit=10", {
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      renderRows(doc, list, Array.isArray(payload.entries) ? payload.entries : [], walletAddress());
      status.textContent = payload.entries?.length
        ? "TOP PILOTS · HIGHEST SCORE PER ADDRESS"
        : "NO GLOBAL SCORES YET";
      return payload.entries || [];
    } catch {
      status.textContent = "GLOBAL BOARD UNAVAILABLE";
      return [];
    }
  }
  async function submit(detail = {}) {
    const address = walletAddress(),
      submission = normalizeLeaderboardSubmission({
        address,
        score: detail.score,
        level: detail.level,
      });
    if (!submission) {
      status.textContent = address ? "SCORE NOT ELIGIBLE" : "CONNECT WALLET TO POST SCORE";
      return null;
    }
    if (submission.score <= latestScore) return refresh();
    latestScore = submission.score;
    status.textContent = "POSTING HIGH SCORE…";
    try {
      const response = await fetchImpl("/api/leaderboard", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(submission),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      renderRows(doc, list, payload.entries || [], address);
      status.textContent = payload.updated ? "GLOBAL HIGH SCORE UPDATED" : "PERSONAL GLOBAL BEST HELD";
      return payload;
    } catch {
      latestScore = -1;
      status.textContent = "HIGH SCORE POST FAILED · RETRY NEXT RESULT";
      return null;
    }
  }
  root.addEventListener("moltwing:score-settled", (event) => submit(event.detail));
  root.addEventListener("moltwing:wallet-state", () => refresh());
  refresh();
  const api = Object.freeze({ refresh, submit });
  root.__moltwingLeaderboard = api;
  return api;
}

if (typeof document !== "undefined" && typeof window !== "undefined")
  mountLeaderboardUI();
