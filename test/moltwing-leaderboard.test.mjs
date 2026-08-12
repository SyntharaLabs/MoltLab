import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import {
  createLeaderboardApi,
  createPostgresLeaderboardStore,
} from "../api/leaderboard/index.js";

const apiSource = await readFile(new URL("../api/leaderboard/index.js", import.meta.url), "utf8");
const functionPackage = JSON.parse(await readFile(new URL("../api/leaderboard/package.json", import.meta.url), "utf8"));
const ADDRESS = "BgTRijKVHNq1dCmn95QNp4HpoBJvQxSSW1foJtNrY6T6";

test("leaderboard function package pins its runtime database dependency", () => {
  assert.equal(functionPackage.type, "module");
  assert.equal(functionPackage.dependencies?.pg, "8.22.0");
});

function response() {
  return {
    statusCode: 0,
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; },
    end(body) { this.payload = JSON.parse(body); return this; },
  };
}

test("embedded MoltWing leaderboard is read-only and rejects unverified score writes", async () => {
  let writeCalls = 0;
  const store = {
    async list() { return []; },
    async rateAllowed() { writeCalls += 1; throw new Error("write path must stay unreachable"); },
    async upsert() { writeCalls += 1; throw new Error("write path must stay unreachable"); },
  };
  const api = createLeaderboardApi({ store });

  const getRes = response();
  await api({ method: "GET", query: { limit: "10" }, headers: {} }, getRes);
  assert.equal(getRes.statusCode, 200);
  assert.deepEqual(getRes.payload, { entries: [] });

  for (const body of [
    { address: "bad", score: -1 },
    { address: ADDRESS, score: 4200, level: 7 },
  ]) {
    const postRes = response();
    await api({ method: "POST", body, headers: {} }, postRes);
    assert.equal(postRes.statusCode, 403);
    assert.deepEqual(postRes.payload, { error: "verified score evidence required" });
  }
  assert.equal(writeCalls, 0);
});

test("leaderboard storage retries schema initialization after a transient failure", async () => {
  let createAttempts = 0;
  const store = createPostgresLeaderboardStore({
    query: async (text) => {
      if (text.includes("CREATE TABLE")) {
        createAttempts += 1;
        if (createAttempts === 1) throw new Error("temporary database outage");
        return { rows: [] };
      }
      return { rows: [] };
    },
  });

  await assert.rejects(store.list(10), /temporary database outage/);
  assert.deepEqual(await store.list(10), []);
  assert.equal(createAttempts, 2);
});

test("leaderboard support code stays outside Vercel's api function discovery tree", async () => {
  assert.match(apiSource, /\.\.\/\.\.\/lib\/moltwing-leaderboard-normalization\.mjs/);
  await access(new URL("../lib/moltwing-leaderboard-normalization.mjs", import.meta.url));
  await assert.rejects(access(new URL("../api/leaderboard/normalization.js", import.meta.url)));
});

test("leaderboard fails closed when storage is not configured", async () => {
  const api = createLeaderboardApi({ env: {} });
  const res = response();
  await api({ method: "GET", query: {}, headers: {} }, res);
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.payload, { error: "leaderboard unavailable" });
});
