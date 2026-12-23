import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { readChanges, resolveBase } from "./index.ts"

// Discovery is under test; an override inherited from the caller's shell would bypass it.
delete process.env.BLOUP_BASE_REF

test("work committed by the agent on a lump branch still counts as changed", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-changes-int-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args: string[]) => execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root, encoding: "utf8" })
  run("init", "-q", "-b", "main")
  writeFileSync(path.join(root, "a.ts"), "a\n")
  run("add", ".")
  run("commit", "-q", "-m", "base")
  run("checkout", "-q", "-b", "lump/features/item")
  writeFileSync(path.join(root, "main.ts"), "export const x = 1\n")
  run("add", ".")
  run("commit", "-q", "-m", "agent committed early")
  const changed = readChanges(resolveBase(["main", "feature/*"], root), undefined, root)
  assert.deepEqual(changed.map((change) => [change.status, change.path]), [["A", "main.ts"]])
})
