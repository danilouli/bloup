import assert from "node:assert/strict"
import { test } from "node:test"
import type { GetTraits, Path, TraitMatch } from "../contracts.ts"
import { allowListProblems } from "./allowList.ts"

const paths: Path[] = [
  { path: "src/cart", type: "folder" },
  { path: "src/cart/apply.ts", type: "file" },
  { path: "src/notes.txt", type: "file" },
]

const stored: Record<string, Array<[string, TraitMatch]>> = {
  "src/cart": [["domain", [true, {}]]],
  "src/cart/apply.ts": [["__ignored__", [true, { parentAtomFolder: "src/cart" }]], ["pure", [true, {}]], ["vue", [false, {}, ["not a component"]]]],
}

const getTraits: GetTraits = (file) => new Map(stored[file] ?? [])

test("an absent list allows every trait", () => {
  assert.deepEqual(allowListProblems({ scope: {}, paths, getTraits }), [])
})

test("an empty list rejects every held trait except __ignored__", () => {
  assert.deepEqual(allowListProblems({ scope: { traits: [] }, paths, getTraits }), [
    'trait "domain" is outside this scope at src/cart',
    'trait "pure" is outside this scope at src/cart/apply.ts',
  ])
})

test("a listed name gives no line, and a trait that does not hold gives no line", () => {
  assert.deepEqual(allowListProblems({ scope: { traits: ["pure"] }, paths, getTraits }), [
    'trait "domain" is outside this scope at src/cart',
  ])
  assert.deepEqual(allowListProblems({ scope: { traits: ["pure", "domain"] }, paths, getTraits }), [])
})
