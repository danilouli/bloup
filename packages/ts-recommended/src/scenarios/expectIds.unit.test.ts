import assert from "node:assert/strict"
import { test } from "node:test"
import { scenarioContract } from "./expectIds.ts"

const empty = { creates: [], updates: [], deletes: [] }

test("creates, updates, and deletes are read", () => {
  const text = `scenarios:
  creates: [cart-03]
  updates: [cart-04]
  deletes: [cart-05]
`
  assert.deepEqual(scenarioContract(text), {
    contract: { creates: ["cart-03"], updates: ["cart-04"], deletes: ["cart-05"] },
    problems: [],
  })
})

test("an omitted scenarios section defaults every list", () => {
  assert.deepEqual(scenarioContract("name: ticket\n"), { contract: empty, problems: [] })
})

test("an omitted list defaults to empty and an explicit empty list stays empty", () => {
  assert.deepEqual(scenarioContract("scenarios:\n  creates: []\n  deletes: [cart-05]\n").contract, {
    creates: [],
    updates: [],
    deletes: ["cart-05"],
  })
})

test("an id in more than one list is refused", () => {
  const text = `scenarios:
  creates: [cart-03]
  updates: [cart-03]
  deletes: [cart-04, cart-03]
`
  assert.deepEqual(scenarioContract(text), {
    contract: { creates: ["cart-03"], updates: ["cart-03"], deletes: ["cart-04", "cart-03"] },
    problems: ['scenario id "cart-03" is in creates, updates and deletes'],
  })
})

test("an id that does not match the pattern is a problem", () => {
  assert.deepEqual(scenarioContract("scenarios:\n  deletes: [cart_03]\n"), {
    contract: { creates: [], updates: [], deletes: ["cart_03"] },
    problems: ['scenario id "cart_03" must match ^[a-z][a-z0-9-]*$'],
  })
})

test("a duplicate id inside one list is a problem", () => {
  assert.deepEqual(scenarioContract("scenarios:\n  updates: [cart-04, cart-04]\n"), {
    contract: { creates: [], updates: ["cart-04", "cart-04"], deletes: [] },
    problems: ['duplicate scenario id "cart-04" in updates'],
  })
})

test("scenarios must be an object of lists", () => {
  assert.deepEqual(scenarioContract("scenarios: []\n"), {
    contract: empty,
    problems: ["scenarios must be an object"],
  })
})

test("each list must be an array when present", () => {
  assert.deepEqual(scenarioContract("scenarios:\n  creates: cart-03\n"), {
    contract: empty,
    problems: ["scenarios.creates must be an array"],
  })
})

test("a list entry must be a string", () => {
  assert.deepEqual(scenarioContract("scenarios:\n  updates: [1]\n"), {
    contract: empty,
    problems: ["scenarios.updates[0] must be a string"],
  })
})

test("invalid YAML and a non-object root are problems", () => {
  const invalid = scenarioContract("scenarios: [\n")
  assert.deepEqual(invalid.contract, empty)
  assert.match(invalid.problems[0] ?? "", /^invalid YAML: \S/)
  assert.deepEqual(scenarioContract("- no\n"), { contract: empty, problems: ["root must be an object"] })
})
