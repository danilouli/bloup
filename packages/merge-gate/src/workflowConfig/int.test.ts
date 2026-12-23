import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { matchesPattern, readWorkflowConfig } from "./index.ts"

const sampleConfig = {
  autoMerge: { enabled: true, method: "rebase" },
  lump: { maxAttempts: 3, baseBranches: ["main", "feature/*"], lockTestsInImpl: true },
  mutation: { maxMutants: 50, minScore: 80, minKills: 1, maxRepairsPerSurvivor: 3, replayKills: 50, integration: false, enabled: false },
  test: { fileTimeoutMs: 120000 },
  protectedPaths: [
    "AGENTS.md",
    "bloup.config.json",
    "package.json",
    "packages/capabilities/**",
    "packages/guards/**",
    ".github/**",
    ".agents/skills/bloup-*/**",
    ".agents/memory/domain/experiment.md",
  ],
  protectedChanges: ["packages/**/ruleset.json"],
  guards: { project: [] },
  capabilities: { envAllowlist: ["NODE_ENV"], forbiddenModules: ["node:fs"], reservedLiterals: ["secrets.json"] },
}

test("workflow config parses from a repo root and protects the frame but not agent territory", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-workflow-config-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  writeFileSync(path.join(root, "bloup.config.json"), `${JSON.stringify(sampleConfig, null, 2)}\n`)
  const config = readWorkflowConfig(root)
  const isProtected = (file: string) => matchesPattern(file, config.protectedPaths)
  for (const file of [
    "bloup.config.json",
    "packages/guards/architecture-sdlc/src/index.ts",
    "packages/capabilities/payment/src/checkout/main.ts",
    ".github/workflows/auto-merge.yml",
    ".agents/skills/bloup-validation/SKILL.md",
    ".agents/memory/domain/experiment.md",
    "AGENTS.md",
    "package.json",
  ]) {
    assert.equal(isProtected(file), true, file)
  }
  for (const file of [
    "packages/core/src/index.ts",
    "packages/tools/e2e/api.test.ts",
    ".agents/memory/notes.md",
    "package-lock.json",
  ]) {
    assert.equal(isProtected(file), false, file)
  }
})
