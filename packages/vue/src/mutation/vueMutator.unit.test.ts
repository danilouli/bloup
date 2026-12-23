import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { test } from "node:test"
import type { MutatorInput } from "@bloupdev/ts-recommended"
import { vueMutants } from "./vueMutator.ts"

const file = "packages/demo/src/domains/widget/main.vue"
const atom = "packages/demo/src/domains/widget"

function input(source: string): MutatorInput {
  return { root: "/repo", atom, file, source }
}

const component = "<template><p v-if=\"!x\">a</p></template>\n<script setup lang=\"ts\">\nconst y = 1\n</script>\n"

test("a script edit maps onto the whole file", () => {
  const mutants = vueMutants(input(component))
  assert.equal(mutants.length, 1)
  const mutant = mutants[0]
  const start = component.indexOf("const y = ") + "const y = ".length
  assert.equal(mutant.start, start)
  assert.equal(mutant.end, start + 1)
  assert.equal(mutant.replacement, "2")
  assert.equal(mutant.atom, atom)
  assert.equal(mutant.file, file)
  const mutated = component.slice(0, mutant.start) + mutant.replacement + component.slice(mutant.end)
  const expected = "<template><p v-if=\"!x\">a</p></template>\n<script setup lang=\"ts\">\nconst y = 2\n</script>\n"
  assert.equal(mutated, expected)
  assert.equal(mutant.sourceHash, createHash("sha256").update(expected).digest("hex"))
  assert.equal(mutant.id, createHash("sha256").update([file, start, start + 1, "2", mutant.sourceHash].join("\u0000")).digest("hex"))
  assert.equal(mutated.slice(0, component.indexOf("<script")), component.slice(0, component.indexOf("<script")))
})

test("a file with no script produces no mutant", () => {
  assert.deepEqual(vueMutants(input("<template><p /></template>")), [])
  assert.deepEqual(vueMutants(input("<template><p /></template>\n<script setup lang=\"ts\">\nconst y = 1\n")), [])
})

test("template text is not mutated", () => {
  const source = "<template><p v-if=\"!ready\">{{ n > 0 }}</p></template>\n<script setup lang=\"ts\">\nconst ready = true\n</script>\n"
  const mutants = vueMutants(input(source))
  const scriptAt = source.indexOf("<script")
  assert.deepEqual(
    mutants.map((mutant) => source.slice(0, mutant.start) + mutant.replacement + source.slice(mutant.end)),
    [source.replace("const ready = true", "const ready = false")],
  )
  for (const mutant of mutants) {
    assert.ok(mutant.start >= scriptAt)
    assert.equal(source.slice(0, scriptAt), (source.slice(0, mutant.start) + mutant.replacement + source.slice(mutant.end)).slice(0, scriptAt))
  }
})
