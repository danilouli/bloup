import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { capabilityDemandProblems, demandsFile } from "./index.ts"

test("a capability proposal across two tickets is accepted once each demand is complete", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-demands-int-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const ticket of ["a", "b"]) mkdirSync(path.join(root, ticket))
  const changes = [{ status: "A" as const, path: "packages/capabilities/llm/src/complete/main.ts", blob: "b" }]

  writeFileSync(path.join(root, "a", demandsFile), "## Why\nx\n## What changes\ny\n## Secrets\nNone\n")
  writeFileSync(path.join(root, "b", demandsFile), "## Why\nx\n")
  assert.equal(capabilityDemandProblems(changes, ["a", "b"], root).length, 2)
  writeFileSync(path.join(root, "b", demandsFile), "## Why\nx\n## What changes\ny\n## Secrets\n| llm | DEEPSEEK_API_KEY | API key | DeepSeek console |\n")
  assert.deepEqual(capabilityDemandProblems(changes, ["a", "b"], root), [])
})
