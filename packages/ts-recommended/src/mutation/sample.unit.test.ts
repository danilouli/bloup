import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { test } from "node:test"
import { sampleMutants } from "./sample.ts"
import type { Mutant } from "./typing.ts"

function hash(text: string): string {
  return createHash("sha256").update(text).digest("hex")
}

function mutant(id: string): Mutant {
  return { id, atom: "pkg/widget", file: "pkg/widget/main.ts", start: 0, end: 1, replacement: id, sourceHash: id }
}

function ids(mutants: readonly Mutant[]): string[] {
  return mutants.map((entry) => entry.id)
}

function hashedOrder(seed: string, mutants: readonly Mutant[], count: number): string[] {
  return [...mutants].sort((left, right) => {
    const leftKey = hash(seed + left.id)
    const rightKey = hash(seed + right.id)
    if (leftKey < rightKey) return -1
    if (leftKey > rightKey) return 1
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
  }).slice(0, count).map((entry) => entry.id)
}

test("the same atom content and count return the same ids in hash order", () => {
  const mutants = ["m", "a", "z", "b", "c"].map(mutant)
  const forward = ids(sampleMutants(mutants, "atom-v1", 2))
  const reversed = ids(sampleMutants([...mutants].reverse(), "atom-v1", 2))
  assert.deepEqual(forward, reversed)
  assert.deepEqual(forward, hashedOrder("atom-v1", mutants, 2))
  assert.notDeepEqual(forward, ids(sampleMutants(mutants, "atom-v2", 2)))
  assert.deepEqual(ids(mutants), ["m", "a", "z", "b", "c"])
})

test("fewer mutants than the count returns every mutant in id order", () => {
  const mutants = [mutant("b"), mutant("a"), mutant("c")]
  assert.deepEqual(ids(sampleMutants(mutants, "atom-v1", 10)), ["a", "b", "c"])
  assert.deepEqual(ids(sampleMutants(mutants, "atom-v2", mutants.length)), ["a", "b", "c"])
})

test("a count of zero returns no mutants", () => {
  assert.deepEqual(sampleMutants([mutant("b"), mutant("a")], "atom-v1", 0), [])
  assert.deepEqual(sampleMutants([], "atom-v1", 0), [])
})
