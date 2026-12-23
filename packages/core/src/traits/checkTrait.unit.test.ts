import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import type { AnyTrait, IsIgnored } from "../contracts.ts"
import { scanTree } from "../load/scanTree.ts"
import { holds, trait } from "../testing/trait.ts"
import { writeProject } from "../testing/writeProject.ts"
import { createCheckTrait } from "./checkTrait.ts"
import { createTraitMemory } from "./traitMemory.ts"

function setup(t: TestContext, traits: AnyTrait[], isIgnored: IsIgnored = () => undefined) {
  const root = writeProject(t, { "src/a.ts": "a", "src/b.ts": "b", "src/cart/index.ts": "index" })
  const memory = createTraitMemory()
  const logs: string[] = []
  const checkTrait = createCheckTrait({ root, traits, scanned: scanTree(root, () => undefined), isIgnored, memory, log: (line) => logs.push(line) })
  return { checkTrait, memory, logs }
}

test("a trait runs once per path and its result is stored and reused", async (t) => {
  let calls = 0
  const { checkTrait, memory } = setup(t, [trait("pure", "file", () => (calls++, [true, { calls }]))])
  assert.deepEqual(await checkTrait("pure", "src/a.ts"), [true, { calls: 1 }])
  assert.deepEqual(await checkTrait("pure", "src/a.ts"), [true, { calls: 1 }])
  assert.equal(calls, 1)
  assert.deepEqual(memory.get("src/a.ts")?.get("pure"), [true, { calls: 1 }])
})

test("a check receives its path, its content, the root, and checkTrait", async (t) => {
  let seen: unknown
  const { checkTrait } = setup(t, [trait("pure", "file", ({ path, content }) => ((seen = { path, content }), holds()))])
  await checkTrait("pure", "src/a.ts")
  assert.deepEqual(seen, {
    path: { path: "src/a.ts", type: "file" },
    content: [{ path: { path: "src/a.ts", type: "file" }, text: "a" }],
  })
})

test("an ignored path stores __ignored__ naming the matching file and runs no check", async (t) => {
  let calls = 0
  const { checkTrait, memory } = setup(t, [trait("pure", "file", () => (calls++, holds()))], (file) => (file === "src/a.ts" ? ".gitignore" : undefined))
  assert.equal(await checkTrait("pure", "src/a.ts"), undefined)
  assert.deepEqual(await checkTrait("__ignored__", "src/a.ts"), [false, { bloupignored: true }, ["this file is in .gitignore"]])
  assert.equal(calls, 0)
  assert.deepEqual([...(memory.get("src/a.ts")?.keys() ?? [])], ["__ignored__"])
})

test("__ignored__ runs first; when it holds, the requested trait is not called", async (t) => {
  const order: string[] = []
  const { checkTrait, memory } = setup(t, [
    trait("pure", "file", () => (order.push("pure"), holds())),
    trait("__ignored__", "file", ({ path }) => (order.push("__ignored__"), path.path === "src/a.ts" ? holds() : [false, {}, ["kept"]])),
  ])
  assert.equal(await checkTrait("pure", "src/a.ts"), undefined)
  assert.deepEqual(await checkTrait("pure", "src/b.ts"), [true, {}])
  assert.deepEqual(order, ["__ignored__", "__ignored__", "pure"])
  assert.deepEqual(memory.get("src/b.ts")?.get("__ignored__"), [false, {}, ["kept"]])
})

test("an unknown trait, a target mismatch, or an unscanned path gives undefined", async (t) => {
  const { checkTrait } = setup(t, [trait("pure", "file", holds), trait("domain", "folder", holds)])
  assert.equal(await checkTrait("store", "src/a.ts"), undefined)
  assert.equal(await checkTrait("pure", "src/cart"), undefined)
  assert.equal(await checkTrait("domain", "src/a.ts"), undefined)
  assert.equal(await checkTrait("pure", "src/missing.ts"), undefined)
})

test("a cycle throws and names every step", async (t) => {
  const { checkTrait } = setup(t, [
    trait("a", "file", async ({ checkTrait }) => (await checkTrait("b", "src/b.ts"), holds())),
    trait("b", "file", async ({ checkTrait }) => (await checkTrait("a", "src/a.ts"), holds())),
  ])
  await assert.rejects(checkTrait("a", "src/a.ts"), /^Error: cycle: a src\/a\.ts → b src\/b\.ts → a src\/a\.ts$/)
})

test("a cycle caught by a check still fails the run", async (t) => {
  const { checkTrait } = setup(t, [
    trait("a", "file", async ({ checkTrait }) => {
      try {
        await checkTrait("a", "src/a.ts")
      } catch {
        // swallowed on purpose
      }
      return holds()
    }),
  ])
  await checkTrait("a", "src/a.ts")
  assert.match(String(checkTrait.failure()), /cycle: a src\/a\.ts → a src\/a\.ts/)
  await assert.rejects(checkTrait("a", "src/b.ts"), /cycle/)
})

test("a false result without problems is stored and logged", async (t) => {
  const { checkTrait, logs } = setup(t, [trait("pure", "file", () => [false, {}, []])])
  assert.deepEqual(await checkTrait("pure", "src/a.ts"), [false, {}, []])
  assert.deepEqual(logs, ["no problems were reported for pure at src/a.ts"])
})

test("a throw from a check propagates", async (t) => {
  const { checkTrait } = setup(t, [trait("pure", "file", () => { throw new Error("boom") })])
  await assert.rejects(checkTrait("pure", "src/a.ts"), /^Error: boom$/)
})
