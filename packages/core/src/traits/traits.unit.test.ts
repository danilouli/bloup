import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { loadScopes, loadTraits, matchIgnored, runTraitPass, scanTree } from "../index.ts"
import { writeProject } from "../testing/writeProject.ts"

const traitsIndex = `
const pure = {
  name: "pure",
  target: "file",
  check: ({ content }) => content[0].text.includes("Date.now") ? [false, {}, ["uses Date.now"]] : [true, { lines: content[0].text.split("\\n").length }],
}
const domain = {
  name: "domain",
  target: "folder",
  check: async ({ path, content, checkTrait }) => {
    const names = content.map((entry) => entry.path.path.slice(path.path.length + 1))
    if (!names.includes("index.ts")) return [false, {}, ["no index.ts"]]
    const apply = await checkTrait("pure", path.path + "/apply.ts")
    return [true, { applyIsPure: apply?.[0] === true }]
  },
}
export default [pure, domain]
`

test("a project's traits run over its tree and land in traits.json", async (t) => {
  const root = writeProject(t, {
    ".gitignore": ".bloup/.cache/\n",
    ".bloup/traits/index.ts": traitsIndex,
    "bloup.scope.ts": "export default { root: true, traits: [\"pure\", \"domain\"], autoIgnoreDirectFolderAtomFiles: true }\n",
    "src/cart/index.ts": "export {}\n",
    "src/cart/apply.ts": "export const apply = 1\n",
    "src/clock/now.ts": "export const now = Date.now()\n",
  })
  const traits = await loadTraits(root)
  const isIgnored = matchIgnored(root)
  const scanned = scanTree(root, isIgnored)
  const scopes = await loadScopes(root, scanned, traits.map((trait) => trait.name))
  await runTraitPass({ root, traits, scopes, scanned, isIgnored, log: () => {} })

  const json = JSON.parse(readFileSync(path.join(root, ".bloup/.cache/traits.json"), "utf8")) as Record<string, Record<string, unknown>>
  assert.deepEqual(json["src/cart"], { domain: [true, { applyIsPure: true }] })
  assert.deepEqual(json["src/cart/apply.ts"], { pure: [true, { lines: 2 }], __ignored__: [true, { parentAtomFolder: "src/cart" }] })
  assert.deepEqual(json["src/cart/index.ts"], { __ignored__: [true, { parentAtomFolder: "src/cart" }] })
  assert.deepEqual(json["src/clock/now.ts"], { pure: [false, {}, ["uses Date.now"]] })
  assert.deepEqual(json["src/clock"], { domain: [false, {}, ["no index.ts"]] })
})
