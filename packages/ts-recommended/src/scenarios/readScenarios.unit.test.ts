import assert from "node:assert/strict"
import { test } from "node:test"
import { readScenarios } from "./readScenarios.ts"

const valid = `scenarios:
  - id: cart-03
    title: refuses to empty an unknown cart
    then: failure and the repository is unchanged
  - id: cart-09
    title: pays the balance
    then: payment recorded
`

test("a valid scenarios file returns each scenario in order", () => {
  assert.deepEqual(readScenarios(valid), {
    scenarios: [
      { id: "cart-03", title: "refuses to empty an unknown cart", then: "failure and the repository is unchanged" },
      { id: "cart-09", title: "pays the balance", then: "payment recorded" },
    ],
    problems: [],
  })
})

test("an empty scenario list is valid", () => {
  assert.deepEqual(readScenarios("scenarios: []\n"), { scenarios: [], problems: [] })
})

test("a missing scenarios list is a problem", () => {
  assert.deepEqual(readScenarios("name: cart\n"), { scenarios: [], problems: ["missing scenarios"] })
})

test("a scenarios value that is not an array is a problem", () => {
  assert.deepEqual(readScenarios("scenarios: {}\n"), { scenarios: [], problems: ["scenarios must be an array"] })
})

test("a non-object root is rejected", () => {
  assert.deepEqual(readScenarios("- cart-03\n").problems, ["root must be an object"])
  assert.deepEqual(readScenarios("cart-03\n").problems, ["root must be an object"])
  assert.deepEqual(readScenarios("null\n").problems, ["root must be an object"])
})

test("empty id, title, and then are problems", () => {
  const text = `scenarios:
  - id: ""
    title: ""
    then: ""
`
  assert.deepEqual(readScenarios(text), {
    scenarios: [{ id: "", title: "", then: "" }],
    problems: ["scenarios[0].id is empty", "scenarios[0].title is empty", "scenarios[0].then is empty"],
  })
})

test("a missing field must be a string", () => {
  const text = `scenarios:
  - id: cart-03
    then: failure
`
  assert.deepEqual(readScenarios(text), {
    scenarios: [],
    problems: ["scenarios[0].title must be a string"],
  })
})

test("a non-string id must be a string", () => {
  const text = `scenarios:
  - id: 3
    title: refuses
    then: failure
`
  assert.deepEqual(readScenarios(text), {
    scenarios: [],
    problems: ["scenarios[0].id must be a string"],
  })
})

test("an id must match the scenario id pattern", () => {
  const text = `scenarios:
  - id: Cart-03
    title: refuses
    then: failure
`
  assert.deepEqual(readScenarios(text).problems, ['scenarios[0].id "Cart-03" must match ^[a-z][a-z0-9-]*$'])
})

test("a duplicate id is a problem and both scenarios are kept", () => {
  const text = `scenarios:
  - id: cart-03
    title: first
    then: failure
  - id: cart-03
    title: second
    then: failure
`
  const result = readScenarios(text)
  assert.equal(result.scenarios.length, 2)
  assert.deepEqual(result.problems, ['scenarios[1].id "cart-03" is duplicated'])
})

test("a scenario that is not an object is a problem", () => {
  assert.deepEqual(readScenarios("scenarios:\n  - cart-03\n"), {
    scenarios: [],
    problems: ["scenarios[0] must be an object"],
  })
})

test("invalid YAML is a problem", () => {
  const result = readScenarios("scenarios: [\n")
  assert.deepEqual(result.scenarios, [])
  assert.equal(result.problems.length, 1)
  assert.match(result.problems[0] ?? "", /^invalid YAML: \S/)
})
