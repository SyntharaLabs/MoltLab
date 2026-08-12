import pg from "pg";
import { sortLeaderboard } from "../../lib/moltwing-leaderboard-normalization.mjs";

const { Pool } = pg;
const TABLE = "public.moltwing_leaderboard_scores";
const CREATE_SQL = `
CREATE TABLE IF NOT EXISTS ${TABLE} (
  address varchar(44) PRIMARY KEY,
  score bigint NOT NULL CHECK (score >= 0 AND score <= 1000000000000),
  level integer NOT NULL CHECK (level >= 1 AND level <= 10000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS moltwing_leaderboard_rank_idx
  ON ${TABLE} (score DESC, level DESC, updated_at ASC, address ASC);
`;

let sharedPool = null;

function databaseUrl(env) {
  const value = String(env.DATABASE_URL || "").trim();
  if (!value) throw Object.assign(new Error("leaderboard storage is not configured"), { status: 503 });
  return value;
}

function defaultQuery(env) {
  sharedPool ||= new Pool({
    connectionString: databaseUrl(env),
    max: 2,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
    allowExitOnIdle: true,
  });
  return (text, values) => sharedPool.query(text, values);
}

export function createPostgresLeaderboardStore({
  env = process.env,
  query = null,
} = {}) {
  const execute = query || defaultQuery(env);
  let ready = null;
  const ensureReady = async () => {
    if (!ready) ready = execute(CREATE_SQL);
    try {
      return await ready;
    } catch (error) {
      ready = null;
      throw error;
    }
  };
  return Object.freeze({
    async list(limit = 10) {
      await ensureReady();
      const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 10)));
      const result = await execute(
        `SELECT address, score, level, updated_at
           FROM ${TABLE}
          ORDER BY score DESC, level DESC, updated_at ASC, address ASC
          LIMIT $1`,
        [safeLimit],
      );
      return sortLeaderboard(
        result.rows.map((row) => ({
          address: String(row.address),
          score: Number(row.score),
          level: Number(row.level),
          updatedAt: new Date(row.updated_at).toISOString(),
        })),
        safeLimit,
      );
    },
  });
}

function send(res, status, payload) {
  res.setHeader?.("cache-control", "no-store");
  res.setHeader?.("x-content-type-options", "nosniff");
  if (typeof res.status === "function") return res.status(status).json(payload);
  res.statusCode = status;
  res.setHeader?.("content-type", "application/json; charset=utf-8");
  return res.end(JSON.stringify(payload));
}

function requestedLimit(req) {
  const raw = req.query?.limit ?? new URL(req.url || "/api/leaderboard", "http://localhost").searchParams.get("limit");
  return Math.max(1, Math.min(100, Math.floor(Number(raw) || 10)));
}

export function createLeaderboardApi({ store = null, env = process.env } = {}) {
  let resolvedStore = store;
  const getStore = () => (resolvedStore ||= createPostgresLeaderboardStore({ env }));
  return async function leaderboardApi(req, res) {
    try {
      if (req.method === "POST")
        return send(res, 403, { error: "verified score evidence required" });
      if (req.method !== "GET") {
        res.setHeader?.("allow", "GET");
        return send(res, 405, { error: "method not allowed" });
      }
      const activeStore = getStore();
      return send(res, 200, { entries: await activeStore.list(requestedLimit(req)) });
    } catch (error) {
      return send(res, Number(error?.status) || 503, { error: "leaderboard unavailable" });
    }
  };
}

export default createLeaderboardApi();
