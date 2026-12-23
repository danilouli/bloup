import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { treeBlobs } from "./main.ts"

test("every committed file maps to its blob, including nested paths with spaces", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-tree-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args: string[]) => execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root, encoding: "utf8" }).trim()
  run("init", "-q")
  mkdirSync(path.join(root, "a dir"))
  writeFileSync(path.join(root, "a dir", "x.ts"), "x\n")
  writeFileSync(path.join(root, "top.json"), "{}\n")
  run("add", ".")
  run("commit", "-q", "-m", "c")
  const blobs = treeBlobs("HEAD", root)
  assert.deepEqual([...blobs.keys()].sort(), ["a dir/x.ts", "top.json"])
  assert.equal(blobs.get("top.json"), run("hash-object", "top.json"))
  assert.throws(() => treeBlobs("missing", root), /git ls-tree/)
})
