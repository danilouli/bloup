import assert from "node:assert/strict"
import { test } from "node:test"
import { scenarioProblems, scenarioProblemsFor, testTitles } from "./matchScenarios.ts"
import type { Scenario } from "./typing.ts"

const cart = (id: string): Scenario => ({ id, title: id, then: "done" })

test("test and it string or template titles are literal", () => {
  const source = "test(\"cart-03 refuses\", () => {})\nit('cart-04 pays')\nit(`cart-09: settles`)\n"
  assert.deepEqual(testTitles(source), [
    { title: "cart-03 refuses", literal: true },
    { title: "cart-04 pays", literal: true },
    { title: "cart-09: settles", literal: true },
  ])
})

test("a template substitution or a non-literal argument is not a literal title", () => {
  const source = "const id = \"cart-03\"\ntest(`cart-${id} refuses`)\ntest(id)\n"
  assert.deepEqual(testTitles(source), [
    { title: "", literal: false },
    { title: "", literal: false },
  ])
})

test("comments, strings, and member calls are not test titles", () => {
  const source = [
    "// test(\"cart-03 comment\")",
    "const sample = \"test(\\\"cart-04 text\\\")\"",
    "describe(\"cart-05 suite\", () => {})",
    "test.only(\"cart-06 only\", () => {})",
    "test(\"cart-07 real\", () => {})",
    "it(`cart-08 real`)",
  ].join("\n")
  assert.deepEqual(testTitles(source), [
    { title: "cart-07 real", literal: true },
    { title: "cart-08 real", literal: true },
  ])
})

test("a title that is the id, or the id plus a space or colon, matches", () => {
  const scenarios = [cart("cart-03")]
  const titles = ["cart-03", "cart-03 refuses", "cart-03: refuses", "cart-03:refuses"]
  for (const title of titles) {
    assert.deepEqual(
      scenarioProblems({ file: "cart/int.test.ts", source: `test(${JSON.stringify(title)})\n`, scenarios }),
      [],
      title,
    )
  }
})

test("cart-03x does not count as cart-03", () => {
  assert.deepEqual(scenarioProblems({
    file: "cart/int.test.ts",
    source: "test(\"cart-03x refuses\")\n",
    scenarios: [cart("cart-03")],
  }), [
    "cart/int.test.ts: test \"cart-03x refuses\" has no scenario",
    "cart/int.test.ts: cart-03 has no test",
  ])
})

test("a shorter id does not match a longer id without a separator", () => {
  assert.deepEqual(scenarioProblems({
    file: "cart/int.test.ts",
    source: "test(\"cart-03 refuses\")\n",
    scenarios: [cart("cart"), cart("cart-03")],
  }), ["cart/int.test.ts: cart has no test"])
})

test("a space after a shorter id matches that id only", () => {
  assert.deepEqual(scenarioProblems({
    file: "cart/int.test.ts",
    source: "test(\"cart refuses\")\n",
    scenarios: [cart("cart"), cart("cart-03")],
  }), ["cart/int.test.ts: cart-03 has no test"])
})

test("a scenario with no literal test is refused", () => {
  assert.deepEqual(scenarioProblems({
    file: "cart/int.test.ts",
    source: "test(\"cart-03 refuses\")\n",
    scenarios: [cart("cart-03"), cart("cart-09")],
  }), ["cart/int.test.ts: cart-09 has no test"])
})

test("a literal title with no scenario is refused", () => {
  assert.deepEqual(scenarioProblems({
    file: "cart/int.test.ts",
    source: "test(\"cart-03 refuses\")\ntest(\"cart-04 pays\")\n",
    scenarios: [cart("cart-03")],
  }), ["cart/int.test.ts: test \"cart-04 pays\" has no scenario"])
})

test("a computed title is refused and does not cover the scenario", () => {
  assert.deepEqual(scenarioProblems({
    file: "cart/int.test.ts",
    source: "const title = \"cart-03 refuses\"\ntest(title)\n",
    scenarios: [cart("cart-03")],
  }), [
    "cart/int.test.ts: test titles must be literals",
    "cart/int.test.ts: cart-03 has no test",
  ])
})

test("two tests for one id are accepted once", () => {
  assert.deepEqual(scenarioProblems({
    file: "cart/int.test.ts",
    source: "test(\"cart-03 refuses\")\ntest(\"cart-03 refuses again\")\n",
    scenarios: [cart("cart-03")],
  }), [])
})

test("a duplicate scenario id is reported once when no test matches", () => {
  assert.deepEqual(scenarioProblems({
    file: "cart/int.test.ts",
    source: "",
    scenarios: [cart("cart-03"), cart("cart-03")],
  }), ["cart/int.test.ts: cart-03 has no test"])
})

test("a duplicate scenario id matches its test only once", () => {
  assert.deepEqual(scenarioProblems({
    file: "cart/int.test.ts",
    source: "test(\"cart-03 refuses\")\n",
    scenarios: [cart("cart-03"), cart("cart-03")],
  }), [])
})

test("a title that matches two ids is refused", () => {
  assert.deepEqual(scenarioProblems({
    file: "cart/int.test.ts",
    source: "test(\"pay now: settles\")\n",
    scenarios: [cart("pay"), cart("pay now")],
  }), ["cart/int.test.ts: test \"pay now: settles\" matches pay and pay now"])
})

test("a support file under int.test can carry a scenario", () => {
  assert.deepEqual(scenarioProblemsFor({
    scenarios: [cart("cart-03"), cart("cart-09")],
    tests: [
      { file: "cart/int.test.ts", source: "test(\"cart-03 refuses\")\n" },
      { file: "cart/int.test/pay/card.ts", source: "it(\"cart-09: pays\")\n" },
    ],
  }), [])
})

test("an extra support-file test is refused and a missing id is reported once", () => {
  assert.deepEqual(scenarioProblemsFor({
    scenarios: [cart("cart-03"), cart("cart-09")],
    tests: [
      { file: "cart/int.test.ts", source: "test(\"cart-03 refuses\")\n" },
      { file: "cart/int.test/pay.ts", source: "test(\"cart-10 pays\")\n" },
    ],
  }), [
    "cart/int.test/pay.ts: test \"cart-10 pays\" has no scenario",
    "cart/int.test.ts: cart-09 has no test",
  ])
})

test("no test files report every scenario once", () => {
  assert.deepEqual(scenarioProblemsFor({
    scenarios: [cart("cart-03")],
    tests: [],
  }), ["int.test.ts: cart-03 has no test"])
})
