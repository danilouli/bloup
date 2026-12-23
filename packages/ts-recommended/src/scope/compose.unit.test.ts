import assert from "node:assert/strict"
import { test } from "node:test"
import type { ScopeCheck } from "@bloupdev/core"
import { composeScopeChecks } from "../index.ts"

const input = {
  root: "/repo",
  scopePath: "",
  paths: [],
  getTraits: () => new Map(),
}

function check(result: [true] | [false, string[]]): ScopeCheck {
  return () => result
}

test("every passing check yields success", async () => {
  const result = await composeScopeChecks([check([true]), check([true])])(input)
  assert.deepEqual(result, [true])
})

test("one failing check returns its lines sorted", async () => {
  const result = await composeScopeChecks([
    check([true]),
    check([false, ["b.ts: broken", "a.ts: broken"]]),
  ])(input)
  assert.deepEqual(result, [false, ["a.ts: broken", "b.ts: broken"]])
})

test("two failing checks return every line sorted", async () => {
  const later: ScopeCheck = async () => [false, ["b.ts: two", "c.ts: three"]]
  const result = await composeScopeChecks([
    check([false, ["b.ts: two", "a.ts: one"]]),
    check([true]),
    later,
  ])(input)
  assert.deepEqual(result, [false, ["a.ts: one", "b.ts: two", "b.ts: two", "c.ts: three"]])
})

test("a throw stops the scope before later checks run", async () => {
  let ran = false
  const checks: ScopeCheck[] = [
    () => {
      throw new Error("scope stopped")
    },
    () => {
      ran = true
      return [false, ["ignored"]]
    },
  ]
  await assert.rejects(async () => {
    await composeScopeChecks(checks)(input)
  }, /scope stopped/)
  assert.equal(ran, false)
})
