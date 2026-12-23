import assert from "node:assert/strict"
import { test } from "node:test"
import { enumerateMutants } from "./enumerate.ts"
import { typescriptMutants } from "./typescriptMutator.ts"
import type { MutatorInput } from "./typing.ts"

const atom = "packages/demo/src/domains/widget"
const tsSource = "const a = 1\n"

function input(source: string, file: string): MutatorInput {
  return { root: "/repo", atom, file, source }
}

test("typescript selects the typescript mutator", () => {
  const entry = input(tsSource, `${atom}/main.ts`)
  assert.deepEqual(enumerateMutants({ ...entry, mutator: "typescript" }), typescriptMutants(entry))
})

test("custom mutators can be supplied via mutators map", () => {
  const entry = input(tsSource, `${atom}/main.ts`)
  const custom = (value: MutatorInput) => [
    { id: "m1", atom: value.atom, file: value.file, start: 0, end: 1, replacement: "x", sourceHash: "h" },
  ]
  assert.deepEqual(enumerateMutants({ ...entry, mutator: "custom", mutators: { custom } }), custom(entry))
})

test("no mutator or unknown mutator returns no mutants", () => {
  const entry = input(tsSource, `${atom}/main.ts`)
  assert.deepEqual(enumerateMutants(entry), [])
  assert.deepEqual(enumerateMutants({ ...entry, mutator: "wiring" }), [])
})
