import assert from "node:assert/strict"
import { test } from "node:test"
import { ownerScope } from "./ownerScope.ts"

const scopePaths = ["", "src", "src/ui"]

test("the root scope owns a path no nested scope covers", () => {
  assert.equal(ownerScope(scopePaths, "README.md"), "")
  assert.equal(ownerScope(scopePaths, "lib/a.ts"), "")
})

test("a scope folder owns itself and everything below it", () => {
  assert.equal(ownerScope(scopePaths, "src"), "src")
  assert.equal(ownerScope(scopePaths, "src/cart/apply.ts"), "src")
  assert.equal(ownerScope(scopePaths, "src/ui"), "src/ui")
  assert.equal(ownerScope(scopePaths, "src/ui/Button.vue"), "src/ui")
})

test("a sibling sharing a prefix is not covered", () => {
  assert.equal(ownerScope(scopePaths, "src-legacy/a.ts"), "")
  assert.equal(ownerScope(scopePaths, "src/uikit/a.ts"), "src")
})

test("the order of scope paths does not change the owner", () => {
  assert.equal(ownerScope(["src/ui", "", "src"], "src/ui/forms/Input.vue"), "src/ui")
})
