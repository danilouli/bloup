import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import { createTraitMemory, readTraitMemory, writeTraitMemory } from "./traitMemory.ts"

test("a new memory is empty", () => {
  assert.equal(createTraitMemory().size, 0)
})

test("memory written to .bloup/.cache/traits.json reads back the same", (t) => {
  const root = writeProject(t, {})
  const memory = createTraitMemory()
  memory.set("src/cart/apply.ts", new Map([
    ["__ignored__", [false, {}, []]],
    ["pure", [true, { usesExternalDeps: false }]],
  ]))
  memory.set("src/cart", new Map([["domain", [false, { missing: ["scenarios.yml"] }, ["no scenarios.yml"]]]]))
  writeTraitMemory(root, memory)
  assert.deepEqual(readTraitMemory(root), memory)
})

test("the cache file is JSON keyed by path, then by trait, paths sorted", (t) => {
  const root = writeProject(t, {})
  const memory = createTraitMemory()
  memory.set("src/b.ts", new Map([["pure", [true, {}]]]))
  memory.set("src/a.ts", new Map([["pure", [true, {}]]]))
  writeTraitMemory(root, memory)
  const json = JSON.parse(readFileSync(path.join(root, ".bloup/.cache/traits.json"), "utf8")) as Record<string, unknown>
  assert.deepEqual(Object.keys(json), ["src/a.ts", "src/b.ts"])
  assert.deepEqual(json["src/a.ts"], { pure: [true, {}] })
})

test("a missing cache is refused with a message naming the command to run", (t) => {
  assert.throws(() => readTraitMemory(writeProject(t, {})), /^Error: traits cache not found: run bloup check traits$/)
})
