import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, relative, resolve } from "node:path";

const BASELINE = "bac5ac32be3b8055db7d595957f00c12264e4db9";
const ORIGINAL_ALLOWLIST = new Set([
  ".gitignore",
  ".vercelignore",
  "index.html",
  "package.json",
  "package-lock.json",
  "vercel.json",
  "test/moltwing-artifact.test.mjs",
  "test/original-runner-integration.test.mjs",
]);

function u32(value) { const out = Buffer.alloc(4); out.writeUInt32BE(value); return out; }
function u64(value) { const out = Buffer.alloc(8); out.writeBigUInt64BE(BigInt(value)); return out; }

async function files(root, directory = root, out = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => Buffer.from(a.name).compare(Buffer.from(b.name)));
  for (const entry of entries) {
    const path = join(directory, entry.name);
    assert.equal(entry.isSymbolicLink(), false, `symlink forbidden: ${relative(root, path)}`);
    if (entry.isDirectory()) await files(root, path, out);
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

test("embedded MoltWing tree is byte-identical to reviewed v18", async () => {
  const root = resolve("moltwing");
  const paths = await files(root);
  let bytes = 0;
  const records = [];
  for (const path of paths) {
    const name = relative(root, path).split("\\").join("/");
    const data = await readFile(path);
    records.push({ name, data });
    bytes += data.length;
  }
  const hash = createHash("sha256")
    .update(Buffer.from("moltwing-frontend-tree-v1\0"))
    .update(u32(records.length))
    .update(u64(bytes));
  for (const { name, data } of records) {
    const encoded = Buffer.from(name);
    hash.update(u32(encoded.length)).update(encoded).update(u64(data.length)).update(data);
  }
  assert.deepEqual(
    { files: records.length, bytes, sha256: hash.digest("hex") },
    { files: 225, bytes: 94_512_343, sha256: "4a82ae6bcf2d8ed07ee4a77afe3857bdc2c90d47717ab0d207418d422ddade52" },
  );
});

test("every non-allowlisted original MoltLab file remains baseline-exact", async () => {
  const names = execFileSync("git", ["ls-tree", "-r", "--name-only", BASELINE], { encoding: "utf8" })
    .trim().split("\n").filter(Boolean);
  for (const name of names) {
    if (ORIGINAL_ALLOWLIST.has(name)) continue;
    const expected = execFileSync("git", ["rev-parse", `${BASELINE}:${name}`], { encoding: "utf8" }).trim();
    const actual = execFileSync("git", ["hash-object", name], { encoding: "utf8" }).trim();
    assert.equal(actual, expected, name);
  }
});

test("manifest pins the exact v18 commit and mounted identity", async () => {
  const manifest = JSON.parse(await readFile("MOLTWING-EMBED-MANIFEST.json", "utf8"));
  assert.equal(manifest.source.commit, "49054bc7f63e0f9b9c4f2f56166d74088b525ae5");
  assert.equal(manifest.mount, "/moltwing/");
  assert.deepEqual(manifest.staticTree, {
    domain: "moltwing-frontend-tree-v1\\0",
    files: 225,
    bytes: 94_512_343,
    sha256: "4a82ae6bcf2d8ed07ee4a77afe3857bdc2c90d47717ab0d207418d422ddade52",
  });
});
