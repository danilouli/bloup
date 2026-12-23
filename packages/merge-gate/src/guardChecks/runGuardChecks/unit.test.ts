import assert from "node:assert/strict"
import { test } from "node:test"
import type { FileChange } from "../../changes/index.ts"
import type { WorkflowConfig } from "../../workflowConfig/index.ts"
import { runGuardChecks, type GuardCheck, type GuardContext, type GuardStage } from "./main.ts"

const config = {
  autoMerge: { enabled: true, method: "rebase" },
  lump: { maxAttempts: 3, baseBranches: ["main"], lockTestsInImpl: true },
  quality: { maxCyclomatic: 6, maxCognitive: 6, unitCoverage: 100, intCoverage: 80, minCloneLines: 3, maxParams: 3 },
  mutation: { maxMutants: 50, minScore: 80, minKills: 1, maxRepairsPerSurvivor: 3, replayKills: 50, integration: true, enabled: true },
  test: { fileTimeoutMs: 30000 },
  protectedPaths: ["sdlc/**"],
  protectedChanges: ["packages/**/ruleset.json"],
  capabilities: { envAllowlist: ["PORT"], forbiddenModules: ["node:fs"], reservedLiterals: ["connectors.secrets.json"] },
  guards: { project: [] },
} as WorkflowConfig & { guards: { project: string[] } }

function context(stage: GuardStage, changes: FileChange[] = []): GuardContext {
  return { stage, ticketDir: null, base: "main", changes, config, root: "/repo" }
}

function check(
  name: string,
  stages: GuardStage[],
  run: GuardCheck["run"],
  advisory?: boolean,
): GuardCheck {
  return advisory === undefined ? { name, stages, run } : { name, stages, advisory, run }
}

test("architecture checks run in declared order before every project check", async () => {
  const order: string[] = []
  const architecture = [
    check("arch-a", ["ci"], async () => {
      order.push("arch-a")
      return []
    }),
    check("arch-b", ["ci"], async () => {
      order.push("arch-b")
      return []
    }),
  ]
  const project = [
    check("project-a", ["ci"], async () => {
      order.push("project-a")
      return []
    }),
  ]
  const outcome = await runGuardChecks(architecture, project, context("ci"))
  assert.deepEqual(order, ["arch-a", "arch-b", "project-a"])
  assert.equal(outcome.ok, true)
  assert.deepEqual(
    outcome.results.map((result) => result.name),
    ["arch-a", "arch-b", "project-a"],
  )
})

test("a check whose stages omit the current stage is not run", async () => {
  const order: string[] = []
  const architecture = [
    check("ci-only", ["ci"], async () => {
      order.push("ci-only")
      return []
    }),
    check("impl-only", ["impl"], async () => {
      order.push("impl-only")
      return ["should not run"]
    }),
  ]
  const project = [
    check("project-impl", ["impl"], async () => {
      order.push("project-impl")
      return ["should not run"]
    }),
    check("project-ci", ["ci"], async () => {
      order.push("project-ci")
      return []
    }),
  ]
  const outcome = await runGuardChecks(architecture, project, context("ci"))
  assert.deepEqual(order, ["ci-only", "project-ci"])
  assert.equal(outcome.ok, true)
  assert.deepEqual(
    outcome.results.map((result) => result.name),
    ["ci-only", "project-ci"],
  )
})

test("an advisory check reports problems without failing the stage", async () => {
  const outcome = await runGuardChecks(
    [check("soft", ["ci"], async () => ["advisory problem"], true)],
    [],
    context("ci"),
  )
  assert.equal(outcome.ok, true)
  assert.deepEqual(outcome.results, [
    { name: "soft", problems: ["advisory problem"], advisory: true, failed: false },
  ])
  assert.equal(outcome.failed, 0)
})

test("a project check reusing an architecture check name fails with duplicate guard check", async () => {
  const order: string[] = []
  const architecture = [
    check("rulesets", ["ci"], async () => {
      order.push("rulesets")
      return []
    }),
  ]
  const project = [
    check("rulesets", ["ci"], async () => {
      order.push("project-rulesets")
      return []
    }),
    check("rulesets", ["ci"], async () => {
      order.push("project-rulesets-again")
      return []
    }),
  ]
  const outcome = await runGuardChecks(architecture, project, context("ci"))
  assert.deepEqual(order, [])
  assert.equal(outcome.ok, false)
  assert.equal(outcome.failed, 0)
  assert.deepEqual(outcome.results, [])
  assert.deepEqual(outcome.problems, ["duplicate guard check rulesets"])
})

test("a failing project check fails the stage after architecture checks have run", async () => {
  const order: string[] = []
  const architecture = [
    check("arch", ["ci"], async () => {
      order.push("arch")
      return []
    }),
  ]
  const project = [
    check("project-fail", ["ci"], async () => {
      order.push("project-fail")
      return ["project added this problem"]
    }),
  ]
  const outcome = await runGuardChecks(architecture, project, context("ci"))
  assert.deepEqual(order, ["arch", "project-fail"])
  assert.equal(outcome.ok, true)
  assert.deepEqual(outcome.results, [
    { name: "arch", problems: [], advisory: false, failed: false },
    { name: "project-fail", problems: ["project added this problem"], advisory: false, failed: true },
  ])
  assert.equal(outcome.failed, 1)
})
