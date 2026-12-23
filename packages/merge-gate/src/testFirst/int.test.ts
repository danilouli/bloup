import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { readContractFiles, recordTestFirst, testFirstEvidenceProblems, testLockProblems, testScopeProblems } from "./index.ts"

test("a test-first ticket is scoped by expect-tests.yml, recorded, and kept from deletion", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-test-first-int-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const ticket = path.join(root, "ticket")
  mkdirSync(ticket)
  mkdirSync(path.join(root, "atom"))
  writeFileSync(path.join(root, "package.json"), "{\"type\":\"module\"}\n")
  writeFileSync(path.join(ticket, "desc.yml"), "workflow: [testImpl, impl]\n")
  writeFileSync(path.join(ticket, "expect.yml"), "files:\n  atom/main.ts:\n    desc: create\n")
  writeFileSync(path.join(ticket, "expect-tests.yml"), "files:\n  atom/unit.test.ts:\n    desc: behavior\n")
  writeFileSync(path.join(root, "atom", "unit.test.ts"), [
    "import assert from \"node:assert/strict\"",
    "import { test } from \"node:test\"",
    "import { double } from \"./main.ts\"",
    "test(\"doubles\", () => assert.equal(double(2), 4))",
  ].join("\n"))
  const scope = readContractFiles(ticket, "expect-tests.yml")
  assert.deepEqual(testScopeProblems([{ status: "A", path: "atom/unit.test.ts", blob: "b" }], scope, ticket), [])
  assert.deepEqual(recordTestFirst(ticket, scope, root), [])
  writeFileSync(path.join(root, "atom", "main.ts"), "export const double = (n: number): number => n * 2\n")
  assert.deepEqual(testFirstEvidenceProblems(ticket, root), [])
  assert.deepEqual(testLockProblems([{ status: "M", path: "atom/unit.test.ts", blob: "c" }], scope), [])
  assert.equal(testLockProblems([{ status: "D", path: "atom/unit.test.ts", blob: null }], scope).length, 1)
})
