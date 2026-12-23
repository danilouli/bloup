import assert from "node:assert/strict"
import { test } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import { loadTraits } from "./loadTraits.ts"

function traitsIndex(names: readonly string[]): string {
  const traits = names.map((name) => `{ name: ${JSON.stringify(name)}, target: "file", check: () => [true, {}] }`)
  return `export default [${traits.join(", ")}]\n`
}

test("traits are returned in the order of the list", async (t) => {
  const root = writeProject(t, { ".bloup/traits/index.ts": traitsIndex(["pure", "__ignored__", "entity-handler"]) })
  const traits = await loadTraits(root)
  assert.deepEqual(traits.map((trait) => trait.name), ["pure", "__ignored__", "entity-handler"])
})

test("a project without .bloup/traits/index.ts has no trait", async (t) => {
  assert.deepEqual(await loadTraits(writeProject(t, { "bloup.scope.ts": "" })), [])
})

test("a name outside letters, digits, - and _ is refused", async (t) => {
  const root = writeProject(t, { ".bloup/traits/index.ts": traitsIndex(["pure", "has space"]) })
  await assert.rejects(loadTraits(root), /\.bloup\/traits\/index\.ts: trait name "has space" must match/)
})

test("a name used twice is refused", async (t) => {
  const root = writeProject(t, { ".bloup/traits/index.ts": traitsIndex(["pure", "pure"]) })
  await assert.rejects(loadTraits(root), /\.bloup\/traits\/index\.ts: trait "pure" is defined twice/)
})

test("a default export that is not a list is refused", async (t) => {
  const root = writeProject(t, { ".bloup/traits/index.ts": "export default { name: \"pure\" }\n" })
  await assert.rejects(loadTraits(root), /the default export must be a list of traits/)
})
