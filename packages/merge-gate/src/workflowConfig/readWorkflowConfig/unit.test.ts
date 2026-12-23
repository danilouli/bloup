import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { parseWorkflowConfig, readWorkflowConfig, workflowConfigProblems } from "./main.ts"

function valid(): Record<string, unknown> {
  return {
    autoMerge: { enabled: true, method: "squash" },
    lump: { maxAttempts: 3, baseBranches: ["main"], lockTestsInImpl: true },
    mutation: { maxMutants: 50, minScore: 80, minKills: 1, maxRepairsPerSurvivor: 3, replayKills: 50, integration: false, enabled: true },
    test: { fileTimeoutMs: 30000 },
    protectedPaths: ["sdlc/**"],
    protectedChanges: ["packages/**/ruleset.json"],
    capabilities: { envAllowlist: ["PORT"], forbiddenModules: ["node:fs"], reservedLiterals: ["connectors.secrets.json"] },
    guards: { project: [] },
  }
}

test("a complete config parses to the same values", () => {
  const config = parseWorkflowConfig(valid())
  assert.equal(config.lump.maxAttempts, 3)
  assert.equal(config.mutation.maxMutants, 50)
  assert.equal(config.mutation.minKills, 1)
  assert.equal(config.mutation.replayKills, 50)
  assert.equal(config.mutation.enabled, true)
  assert.equal(config.test.fileTimeoutMs, 30000)
  assert.deepEqual(config.protectedPaths, ["sdlc/**"])
})

test("an unknown setting is refused so a typo cannot disable a check", () => {
  const raw = valid()
  raw.quality = { ...(raw.quality as object), maxCyclomatik: 99 }
  assert.deepEqual(workflowConfigProblems(raw), ["quality.maxCyclomatik is not a known setting"])
})

test("quality.maxCrap is refused as an unknown setting after CRAP was removed", () => {
  const raw = valid()
  raw.quality = { ...(raw.quality as object), maxCrap: 30 }
  assert.deepEqual(workflowConfigProblems(raw), ["quality.maxCrap is not a known setting"])
})

test("each kind of invalid value names the setting and the expected shape", () => {
  const raw = valid()
  raw.autoMerge = { enabled: "yes", method: "fast-forward" }
  raw.lump = { maxAttempts: 0, baseBranches: [""], lockTestsInImpl: true }
  assert.deepEqual(workflowConfigProblems(raw), [
    "autoMerge.enabled must be a boolean",
    "autoMerge.method must be one of squash, merge, rebase",
    "lump.maxAttempts must be an integer from 1 to 10",
    "lump.baseBranches must be a list of non-empty strings",
  ])
})

test("range boundaries are inclusive and fractions are refused", () => {
  const raw = valid()
  raw.lump = { maxAttempts: 1, baseBranches: ["main"], lockTestsInImpl: false }
  assert.deepEqual(workflowConfigProblems(raw), [])
  raw.lump = { maxAttempts: 10, baseBranches: ["main"], lockTestsInImpl: false }
  assert.deepEqual(workflowConfigProblems(raw), [])
  raw.lump = { maxAttempts: 11, baseBranches: ["main"], lockTestsInImpl: false }
  assert.deepEqual(workflowConfigProblems(raw), ["lump.maxAttempts must be an integer from 1 to 10"])
  raw.lump = { maxAttempts: 2.5, baseBranches: ["main"], lockTestsInImpl: false }
  assert.deepEqual(workflowConfigProblems(raw), ["lump.maxAttempts must be an integer from 1 to 10"])
  raw.lump = { maxAttempts: 3, baseBranches: ["main"], lockTestsInImpl: true }
  raw.mutation = { maxMutants: 1, minScore: 0, minKills: 0, maxRepairsPerSurvivor: 0, replayKills: 0, integration: false, enabled: false }
  assert.deepEqual(workflowConfigProblems(raw), [])
  raw.mutation = { maxMutants: 1000, minScore: 100, minKills: 1000, maxRepairsPerSurvivor: 10, replayKills: 100, integration: true, enabled: true }
  assert.deepEqual(workflowConfigProblems(raw), [])
  raw.mutation = { maxMutants: 1001, minScore: 100, minKills: 1000, maxRepairsPerSurvivor: 10, replayKills: 100, integration: true, enabled: true }
  assert.deepEqual(workflowConfigProblems(raw), ["mutation.maxMutants must be an integer from 1 to 1000"])
  raw.mutation = { maxMutants: 1000, minScore: 101, minKills: 1000, maxRepairsPerSurvivor: 10, replayKills: 100, integration: true, enabled: true }
  assert.deepEqual(workflowConfigProblems(raw), ["mutation.minScore must be an integer from 0 to 100"])
  raw.mutation = { maxMutants: 1000, minScore: 100, minKills: 1001, maxRepairsPerSurvivor: 10, replayKills: 100, integration: true, enabled: true }
  assert.deepEqual(workflowConfigProblems(raw), ["mutation.minKills must be an integer from 0 to 1000"])
  raw.mutation = { maxMutants: 1000, minScore: 100, minKills: 1000, maxRepairsPerSurvivor: 11, replayKills: 100, integration: true, enabled: true }
  assert.deepEqual(workflowConfigProblems(raw), ["mutation.maxRepairsPerSurvivor must be an integer from 0 to 10"])
  raw.mutation = { maxMutants: 1000, minScore: 100, minKills: 1000, maxRepairsPerSurvivor: 10, replayKills: 101, integration: true, enabled: true }
  assert.deepEqual(workflowConfigProblems(raw), ["mutation.replayKills must be an integer from 0 to 100"])
})

test("a missing section is reported for each of its settings", () => {
  const raw = valid()
  delete raw.mutation
  assert.deepEqual(workflowConfigProblems(raw), [
    "mutation.maxMutants must be an integer from 1 to 1000",
    "mutation.minScore must be an integer from 0 to 100",
    "mutation.minKills must be an integer from 0 to 1000",
    "mutation.maxRepairsPerSurvivor must be an integer from 0 to 10",
    "mutation.replayKills must be an integer from 0 to 100",
    "mutation.integration must be a boolean",
    "mutation.enabled must be a boolean",
  ])
})

test("a non-object root is refused and parse throws with every problem", () => {
  assert.ok(workflowConfigProblems([]).includes("the root is not a known setting"))
  assert.throws(() => parseWorkflowConfig({ ...valid(), extra: 1 }), /Invalid bloup\.config\.json:\n- extra is not a known setting/)
  assert.throws(
    () => parseWorkflowConfig({ ...valid(), extra: 1, also: 2 }),
    /Invalid bloup\.config\.json:\n- extra is not a known setting\n- also is not a known setting/,
  )
})

test("the file is read from the given root", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-config-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  writeFileSync(path.join(root, "bloup.config.json"), JSON.stringify(valid()))
  assert.equal(readWorkflowConfig(root).autoMerge.enabled, true)
  rmSync(path.join(root, "bloup.config.json"))
  assert.throws(() => readWorkflowConfig(root), /ENOENT/)
})

test("guards.project is accepted as a list of package names including empty", () => {
  const empty = { ...valid(), guards: { project: [] } }
  assert.deepEqual(workflowConfigProblems(empty), [])
  assert.deepEqual((parseWorkflowConfig(empty) as unknown as { guards: { project: string[] } }).guards.project, [])
  const named = { ...valid(), guards: { project: ["@bloup/bloupexp-example"] } }
  assert.deepEqual(workflowConfigProblems(named), [])
  assert.deepEqual((parseWorkflowConfig(named) as unknown as { guards: { project: string[] } }).guards.project, [
    "@bloup/bloupexp-example",
  ])
})

test("guards.project refuses a non-list or empty string entry", () => {
  assert.deepEqual(workflowConfigProblems({ ...valid(), guards: { project: "not-a-list" } }), [
    "guards.project must be a list of non-empty strings",
  ])
  assert.deepEqual(workflowConfigProblems({ ...valid(), guards: { project: [""] } }), [
    "guards.project must be a list of non-empty strings",
  ])
  assert.deepEqual(workflowConfigProblems({ ...valid(), guards: { project: [1] } }), [
    "guards.project must be a list of non-empty strings",
  ])
})

test("an unknown guards key is refused so a typo cannot disable a check", () => {
  assert.deepEqual(workflowConfigProblems({ ...valid(), guards: { project: [], skipArchitecture: true } }), [
    "guards.skipArchitecture is not a known setting",
  ])
})

test("test.fileTimeoutMs is a whole number of milliseconds within its range", () => {
  assert.deepEqual(workflowConfigProblems({ ...valid(), test: { fileTimeoutMs: 1000 } }), [])
  assert.deepEqual(workflowConfigProblems({ ...valid(), test: { fileTimeoutMs: 600000 } }), [])
  assert.deepEqual(workflowConfigProblems({ ...valid(), test: { fileTimeoutMs: 999 } }), [
    "test.fileTimeoutMs must be an integer from 1000 to 600000",
  ])
  assert.deepEqual(workflowConfigProblems({ ...valid(), test: { fileTimeoutMs: 600001 } }), [
    "test.fileTimeoutMs must be an integer from 1000 to 600000",
  ])
  const raw = valid()
  delete raw.test
  assert.deepEqual(workflowConfigProblems(raw), ["test.fileTimeoutMs must be an integer from 1000 to 600000"])
})
