import assert from "node:assert/strict"
import { test } from "node:test"
import type { FileChange } from "../../changes/index.ts"
import { testLockProblems, testScopeProblems } from "./main.ts"

const ticket = ".lumpcode/lumps/features/backlogItems/todo/t"

function change(status: FileChange["status"], file: string): FileChange {
  return { status, path: file, blob: status === "D" ? null : "b" }
}

test("testImpl may change only the contracted test files and its ticket folder", () => {
  const scope = ["pkg/src/a/unit.test.ts", "pkg/src/d/cases/a.ts"]
  assert.deepEqual(testScopeProblems([
    change("A", "pkg/src/a/unit.test.ts"),
    change("M", "./pkg/src/d/cases/a.ts"),
    change("A", `${ticket}/test-first.json`),
  ], scope, ticket), [])
  assert.deepEqual(testScopeProblems([change("A", "pkg/src/a/main.ts"), change("A", `${ticket}/nested/x.json`)], scope, ticket), [
    "pkg/src/a/main.ts: testImpl may only change files listed in expect-tests.yml",
    `${ticket}/nested/x.json: testImpl may only change files listed in expect-tests.yml`,
  ])
})

test("a ticket without expects names its own test scope in the problem", () => {
  assert.deepEqual(testScopeProblems([change("A", "pkg/src/a/main.ts")], ["pkg/src/a/unit.test.ts"], ticket, "test files"), [
    "pkg/src/a/main.ts: testImpl may only change test files",
  ])
})

test("implementation may add or edit tests but not delete them", () => {
  assert.deepEqual(testLockProblems([
    change("A", "pkg/src/new/unit.test.ts"),
    change("M", "pkg/src/a/unit.test.ts"),
    change("M", "pkg/src/a/main.ts"),
    change("M", "packages/tools/e2e/flow.test.ts"),
    change("M", "pkg/src/d/cases/a.ts"),
  ], ["pkg/src/d/cases/a.ts"]), [])
  assert.deepEqual(testLockProblems([
    change("D", "pkg/src/a/unit.test.ts"),
    change("D", "pkg/src/d/int.test.ts"),
    change("D", "packages/tools/e2e/flow.test.ts"),
    change("D", "pkg/src/d/cases/a.ts"),
  ], ["pkg/src/d/cases/a.ts"]).map((problem) => problem.split(":")[0]), [
    "pkg/src/a/unit.test.ts",
    "packages/tools/e2e/flow.test.ts",
    "pkg/src/d/cases/a.ts",
  ])
})

test("a domain integration test deletion is left to the domain trait", () => {
  assert.deepEqual(testLockProblems([
    change("D", "pkg/src/d/int.test.ts"),
    change("D", "pkg/src/d/int.test/x.unit.test.ts"),
    change("D", "pkg/src/d/int.test/nested/y.unit.test.ts"),
    change("D", "pkg/src/a/unit.test.ts"),
    change("M", "pkg/src/a/main.ts"),
    change("D", "pkg/src/point.test.ts"),
    change("D", "pkg/src/d/int.testing/x.unit.test.ts"),
  ], []).map((problem) => problem.split(":")[0]), [
    "pkg/src/a/unit.test.ts",
    "pkg/src/point.test.ts",
    "pkg/src/d/int.testing/x.unit.test.ts",
  ])
  assert.deepEqual(testLockProblems([
    change("D", "pkg/src/d/int.test.ts"),
    change("D", "pkg/src/d/int.test/x.unit.test.ts"),
  ], [
    "pkg/src/d/int.test.ts",
    "pkg/src/d/int.test/x.unit.test.ts",
  ]).map((problem) => problem.split(":")[0]), [
    "pkg/src/d/int.test.ts",
    "pkg/src/d/int.test/x.unit.test.ts",
  ])
})

test("a removed package may delete its own tests, but locked contract tests still cannot go", () => {
  assert.deepEqual(testLockProblems([
    change("D", "packages/capabilities/runtime/package.json"),
    change("D", "packages/capabilities/runtime/src/capabilitySecret/unit.test.ts"),
    change("D", "packages/capabilities/runtime/src/int.test.ts"),
    change("D", "packages/other/src/kept/unit.test.ts"),
  ], []).map((problem) => problem.split(":")[0]), [
    "packages/other/src/kept/unit.test.ts",
  ])
  assert.deepEqual(testLockProblems([
    change("D", "packages/capabilities/runtime/package.json"),
    change("D", "packages/capabilities/runtime/src/capabilitySecret/unit.test.ts"),
  ], ["packages/capabilities/runtime/src/capabilitySecret/unit.test.ts"]).map((problem) => problem.split(":")[0]), [
    "packages/capabilities/runtime/src/capabilitySecret/unit.test.ts",
  ])
})

test("a retired atom may delete its unit test when its main.ts is deleted too", () => {
  assert.deepEqual(testLockProblems([
    change("D", "packages/guards/architecture-rulesets/src/domains/presets/core/main.ts"),
    change("D", "packages/guards/architecture-rulesets/src/domains/presets/core/unit.test.ts"),
    change("D", "packages/guards/architecture-rulesets/src/domains/presets/scripts/index.ts"),
    change("D", "packages/guards/architecture-rulesets/src/domains/presets/scripts/unit.test.ts"),
  ], []).map((problem) => problem.split(":")[0]), [
    "packages/guards/architecture-rulesets/src/domains/presets/scripts/unit.test.ts",
  ])
})
