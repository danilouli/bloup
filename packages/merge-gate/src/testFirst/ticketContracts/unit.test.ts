import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { contractFiles, readContractFiles, ticketWorkflow } from "./main.ts"

test("file keys are read from the files map, quoted or not", () => {
  const yaml = [
    "desc: \"x\"",
    "files:",
    "  packages/core/src/a/main.ts:",
    "    desc: \"a: b\"",
    "    \"+\": 3",
    "    symbols:",
    "      a: create",
    "  \"packages/core/src/a b/unit.test.ts\":",
    "    desc: y",
    "  # a comment:",
    "other:",
    "  not/a/file.ts:",
  ].join("\n")
  assert.deepEqual(contractFiles(yaml), ["packages/core/src/a/main.ts", "packages/core/src/a b/unit.test.ts"])
  assert.deepEqual(contractFiles("desc: none\n"), [])
})

test("the workflow is read inline or as a list", (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "bloup-ticket-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  assert.deepEqual(ticketWorkflow(dir), [])
  writeFileSync(path.join(dir, "desc.yml"), "name: a\nworkflow: [testImpl, impl]\n")
  assert.deepEqual(ticketWorkflow(dir), ["testImpl", "impl"])
  writeFileSync(path.join(dir, "desc.yml"), "name: a\nworkflow:\n  - directImpl\npriority: 1\n")
  assert.deepEqual(ticketWorkflow(dir), ["directImpl"])
  assert.throws(() => readContractFiles(dir, "expect.yml"), /Missing expect\.yml/)
})
