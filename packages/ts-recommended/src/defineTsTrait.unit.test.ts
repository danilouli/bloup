import assert from "node:assert/strict"
import { test } from "node:test"
import { holds } from "./testing/trait.ts"
import { defineTsTrait } from "./defineTsTrait.ts"

function literalPure(name: "pure") {
  return name
}

test("returns the same object and keeps the literal name", () => {
  const input = {
    name: "pure" as const,
    target: "file" as const,
    check: () => holds(),
  }
  const trait = defineTsTrait(input)
  assert.equal(trait, input)
  assert.equal(literalPure(trait.name), "pure")
})