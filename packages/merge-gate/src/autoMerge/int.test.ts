import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { readChanges } from "../changes/index.ts"
import { autoMergeBlockers, type MergePolicy } from "./index.ts"

const policy: MergePolicy = {
  protectedPaths: ["bloup.config.json", ".lumpcode/**"],
  protectedChanges: ["packages/**/ruleset.json"],
}

test("a lump PR that finishes a ticket can auto-merge under policy", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-merge-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args: string[]) => execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root, encoding: "utf8" })
  const todo = path.join(root, ".lumpcode/lumps/features/backlogItems/todo/item")
  mkdirSync(todo, { recursive: true })
  mkdirSync(path.join(root, "packages/core/src"), { recursive: true })
  writeFileSync(path.join(todo, "desc.yml"), "name: item\n")
  writeFileSync(path.join(todo, "expect.yml"), "files: {}\n")
  run("init", "-q", "-b", "main")
  run("add", ".")
  run("commit", "-q", "-m", "base")
  const completed = path.join(root, ".lumpcode/lumps/features/backlogItems/completed/item")
  mkdirSync(path.dirname(completed), { recursive: true })
  renameSync(todo, completed)
  writeFileSync(path.join(completed, "desc.yml"), "name: item\ncompletedAt: now\n")
  writeFileSync(path.join(completed, "mutation-proof.json"), "{}\n")
  writeFileSync(path.join(root, "packages/core/src/index.ts"), "export {}\n")
  const input = { changes: readChanges("HEAD", undefined, root) }
  assert.deepEqual(autoMergeBlockers(input, policy), [])

  writeFileSync(path.join(root, "bloup.config.json"), "{}\n")
  writeFileSync(path.join(completed, "expect.yml"), "files: { widened: {} }\n")
  writeFileSync(path.join(root, ".lumpcode/lumps/features/config.ts"), "export {}\n")
  writeFileSync(path.join(root, ".lumpcode/lumps/features/notes.md"), "# notes\n")
  const blocked = autoMergeBlockers({ changes: readChanges("HEAD", undefined, root) }, policy)
  assert.deepEqual(blocked.map((blocker) => blocker.path).sort(), [
    ".lumpcode/lumps/features/config.ts",
    "bloup.config.json",
  ])
})
