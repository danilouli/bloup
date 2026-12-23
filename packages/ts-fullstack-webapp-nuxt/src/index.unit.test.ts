import assert from "node:assert/strict"
import { test } from "node:test"
import {
  nuxtDomainTrait,
  nuxtRecipeCliHooks,
  nuxtScopeCheck,
  nuxtShapeTraits,
} from "./index.ts"

test("nuxtShapeTraits composes function, vue-component, schema, types, constants, and domain in order", () => {
  assert.deepEqual(nuxtShapeTraits.map((trait) => trait.name), [
    "function",
    "vue-component",
    "schema",
    "types",
    "constants",
    "domain",
  ])
  assert.equal(nuxtShapeTraits.at(-1), nuxtDomainTrait)
})

test("nuxtScopeCheck returns a ScopeCheck function", () => {
  const check = nuxtScopeCheck()
  assert.equal(typeof check, "function")
})

test("nuxtRecipeCliHooks wires Vue script extraction, integration, and wiring compilation", () => {
  assert.equal(typeof nuxtRecipeCliHooks.extractScript, "function")
  assert.equal(nuxtRecipeCliHooks.extraIntegrationChecks?.length, 1)
  assert.equal(nuxtRecipeCliHooks.compileWiring?.("<template><p>ok</p></template>", "main.vue"), true)
  assert.equal(nuxtRecipeCliHooks.compileWiring?.("const x = 1\n", "main.ts"), true)
  assert.equal(nuxtRecipeCliHooks.compileWiring?.("const x = (\n", "main.ts"), false)
})
