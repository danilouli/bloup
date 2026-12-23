import assert from "node:assert/strict"
import { test } from "node:test"
import { buildImportGraph } from "./buildImportGraph/index.ts"
import { fixtureRepo, idleAtom, trimAtom } from "./int.test/fixtureRepo.ts"
import { reachableProblems } from "./reachableProblems/index.ts"

test("a fixture capability, connector, driver, and extensions form a closed locked graph", (t) => {
  const root = fixtureRepo(t)
  const graph = buildImportGraph(root)
  assert.deepEqual(
    [...graph.usedAtoms("packages/capabilities/cloud/src/domains/cloud/putObject/main.ts")].sort(),
    [
      "packages/connectors/db/src/domains/db/client/main.ts",
      "packages/core/extensions/src/domains/ext/trim/main.ts",
    ],
  )
})

test("a value change to a reached util is reported and a type-only change is not", (t) => {
  const root = fixtureRepo(t)
  const valueBefore = "export function trim(value: string): string { return value.trim() }\n"
  const valueAfter = "export function trim(value: string): string { return value.trim().toUpperCase() }\n"
  assert.deepEqual(
    reachableProblems(root, [{ path: trimAtom, before: valueBefore, after: valueAfter }]),
    [`${trimAtom}: reachable extension change needs accept`],
  )
  const typeBefore = [
    "export type Kind = \"path\"",
    "export function trim(value: string): string { return value.trim() }",
    "",
  ].join("\n")
  const typeAfter = [
    "export type Kind = \"path\" | \"key\"",
    "export function trim(value: string): string { return value.trim() }",
    "",
  ].join("\n")
  assert.deepEqual(
    reachableProblems(root, [{ path: trimAtom, before: typeBefore, after: typeAfter }]),
    [],
  )
  assert.deepEqual(
    reachableProblems(root, [{
      path: idleAtom,
      before: "export function idle(): boolean { return true }\n",
      after: "export function idle(): boolean { return false }\n",
    }]),
    [],
  )
})
