import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import { runScenarios } from "./runScenarios.ts"

const scenarios = [
  "scenarios:",
  "  - id: cart-01",
  "    title: pays",
  "    then: The cart pays.",
  "",
].join("\n")

const matched = [
  "import { test } from \"node:test\"",
  "test(\"cart-01 pays\", () => {})",
  "",
].join("\n")

function domain(t: TestContext, files: Record<string, string>): string {
  return writeProject(t, {
    "pkg/src/domains/cart/scenarios.yml": scenarios,
    ...files,
  })
}

test("a support-file test without a scenario is ignored", (t) => {
  const root = domain(t, {
    "pkg/src/domains/cart/int.test.ts": matched,
    "pkg/src/domains/cart/int.test/nested/helper.unit.test.ts": [
      "import { test } from \"node:test\"",
      "test(\"helper with no scenario\", () => {})",
      "",
    ].join("\n"),
  })
  assert.deepEqual(runScenarios({ root }), [])
})

test("a top-level int.test.ts test without a scenario fails", (t) => {
  const root = domain(t, {
    "pkg/src/domains/cart/int.test.ts": [
      matched.trimEnd(),
      "test(\"orphan title\", () => {})",
      "",
    ].join("\n"),
    "pkg/src/domains/cart/int.test/pay.unit.test.ts": [
      "import { test } from \"node:test\"",
      "test(\"cart-01 pays\", () => {})",
      "",
    ].join("\n"),
  })
  assert.deepEqual(runScenarios({ root, domain: "pkg/src/domains/cart" }), [
    "pkg/src/domains/cart/int.test.ts: test \"orphan title\" has no scenario",
  ])
})

test("a scenario covered only by a support file still has no test", (t) => {
  const root = domain(t, {
    "pkg/src/domains/cart/int.test.ts": "import { test } from \"node:test\"\ntest(\"unrelated\", () => {})\n",
    "pkg/src/domains/cart/int.test/pay.unit.test.ts": matched,
  })
  assert.deepEqual(runScenarios({ root, domain: "pkg/src/domains/cart" }), [
    "pkg/src/domains/cart/int.test.ts: test \"unrelated\" has no scenario",
    "pkg/src/domains/cart/int.test.ts: cart-01 has no test",
  ])
})
