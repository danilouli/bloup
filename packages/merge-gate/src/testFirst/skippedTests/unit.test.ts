import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { skippedTestFileProblems, skippedTestProblems } from "./main.ts"

test("a real test is accepted and every skip form is refused", () => {
  assert.deepEqual(skippedTestProblems("test(\"works\", () => {})"), [])
  for (const source of [
    "test.skip(\"later\", () => {})",
    "describe.skip(\"later\", () => {})",
    "it.todo(\"later\", () => {})",
    "test(\"later\", { skip: true }, () => {})",
    "test(\"later\", { todo: true }, () => {})",
  ]) {
    assert.deepEqual(skippedTestProblems(source), ["skipped tests are refused"])
  }
})

test("only an existing test file on the locked paths is scanned", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-skipped-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(path.join(root, "pkg"))
  writeFileSync(path.join(root, "pkg", "unit.test.ts"), "test.skip(\"later\", () => {})\n")
  writeFileSync(path.join(root, "pkg", "main.ts"), "test.skip(\"not a test file\", () => {})\n")
  assert.deepEqual(skippedTestFileProblems(["pkg/unit.test.ts", "pkg/main.ts", "pkg/missing.test.ts"], root), [
    "pkg/unit.test.ts: skipped tests are refused",
  ])
})
