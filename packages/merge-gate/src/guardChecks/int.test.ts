import assert from "node:assert/strict"
import { test } from "node:test"
import type { WorkflowConfig } from "../workflowConfig/index.ts"
import { runGuardChecks, type GuardCheck, type GuardContext, type GuardStage } from "./index.ts"
import projectFixture from "./int.test/projectGuard.ts"

const config = {
  autoMerge: { enabled: true, method: "rebase" },
  lump: { maxAttempts: 3, baseBranches: ["main"], lockTestsInImpl: true },
  quality: { maxCyclomatic: 6, maxCognitive: 6, unitCoverage: 100, intCoverage: 80, minCloneLines: 3, maxParams: 3 },
  mutation: { maxMutants: 50, minScore: 80, minKills: 1, maxRepairsPerSurvivor: 3, replayKills: 50, integration: true, enabled: true },
  test: { fileTimeoutMs: 30000 },
  protectedPaths: ["sdlc/**"],
  protectedChanges: ["packages/**/ruleset.json"],
  capabilities: { envAllowlist: ["PORT"], forbiddenModules: ["node:fs"], reservedLiterals: ["connectors.secrets.json"] },
  guards: { project: ["@bloup/bloupexp-fixture"] },
} as WorkflowConfig & { guards: { project: string[] } }

function context(stage: GuardStage): GuardContext {
  return { stage, ticketDir: null, base: "main", changes: [], config, root: process.cwd() }
}

test("a project guard fixture adds a problem after every architecture check", async () => {
  const order: string[] = []
  const architecture: GuardCheck[] = [
    {
      name: "arch-one",
      stages: ["ci"],
      run: async () => {
        order.push("arch-one")
        return []
      },
    },
    {
      name: "arch-two",
      stages: ["ci"],
      run: async () => {
        order.push("arch-two")
        return []
      },
    },
  ]
  const project = projectFixture as GuardCheck[]
  const outcome = await runGuardChecks(architecture, project, context("ci"))
  assert.deepEqual(order, ["arch-one", "arch-two"])
  assert.equal(outcome.ok, true)
  assert.deepEqual(
    outcome.results.map((result) => result.name),
    ["arch-one", "arch-two", "project-fixture"],
  )
  assert.deepEqual(outcome.results[2], {
    name: "project-fixture",
    problems: ["project fixture problem"],
    advisory: false,
    failed: true,
  })
  assert.equal(outcome.failed, 1)
})

test("a project guard fixture that reuses an architecture check name fails validation", async () => {
  const architecture: GuardCheck[] = [
    { name: "project-fixture", stages: ["ci"], run: async () => [] },
  ]
  const project = projectFixture as GuardCheck[]
  const outcome = await runGuardChecks(architecture, project, context("ci"))
  assert.equal(outcome.ok, false)
  assert.equal(outcome.failed, 0)
  assert.deepEqual(outcome.results, [])
  assert.deepEqual(outcome.problems, ["duplicate guard check project-fixture"])
})
