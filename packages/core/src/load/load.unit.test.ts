import assert from "node:assert/strict"
import { test } from "node:test"
import { loadScopes, loadTraits, matchIgnored, ownerScope, scanTree } from "../index.ts"
import { writeProject } from "../testing/writeProject.ts"

test("a project loads its traits, ignore rules, tree, and scopes together", async (t) => {
  const root = writeProject(t, {
    ".git/HEAD": "ref",
    ".gitignore": "node_modules/\n.bloup/.cache/\n",
    ".bloupignore": "fixtures/\n",
    ".bloup/traits/index.ts": "export default [{ name: \"pure\", target: \"file\", check: () => [true, {}] }, { name: \"domain\", target: \"folder\", check: () => [true, {}] }]\n",
    ".bloup/.cache/traits.json": "{}",
    "node_modules/x/index.js": "",
    "fixtures/a.ts": "",
    "bloup.scope.ts": "export default { root: true, traits: [\"pure\", \"domain\"] }\n",
    "src/bloup.scope.ts": "export default (parent) => ({ ...parent, root: undefined, traits: [\"domain\"] })\n",
    "src/cart/apply.ts": "",
    "src/ui/bloup.scope.ts": "export default { traits: [\"pure\"] }\n",
    "src/ui/Button.vue": "",
  })

  const traits = await loadTraits(root)
  const isIgnored = matchIgnored(root)
  const scanned = scanTree(root, isIgnored)
  const scopes = await loadScopes(root, scanned, traits.map((trait) => trait.name))
  const scopePaths = scopes.map((entry) => entry.scopePath)

  const paths = scanned.map((entry) => entry.path)
  for (const ignored of [".git", "node_modules", "fixtures", ".bloup/.cache"]) {
    assert.equal(paths.some((file) => file === ignored || file.startsWith(`${ignored}/`)), false, ignored)
  }
  assert.deepEqual(scopePaths, ["", "src", "src/ui"])
  assert.deepEqual(
    Object.fromEntries(scanned.map((entry) => [entry.path, ownerScope(scopePaths, entry.path)])),
    {
      ".bloup": "",
      ".bloup/traits": "",
      ".bloup/traits/index.ts": "",
      ".bloupignore": "",
      ".gitignore": "",
      "bloup.scope.ts": "",
      src: "src",
      "src/bloup.scope.ts": "src",
      "src/cart": "src",
      "src/cart/apply.ts": "src",
      "src/ui": "src/ui",
      "src/ui/Button.vue": "src/ui",
      "src/ui/bloup.scope.ts": "src/ui",
    },
  )
})

test("a project with only a root scope loads with no trait and one scope", async (t) => {
  const root = writeProject(t, { "bloup.scope.ts": "export default { root: true }\n" })
  const traits = await loadTraits(root)
  const scopes = await loadScopes(root, scanTree(root, matchIgnored(root)), traits.map((trait) => trait.name))
  assert.deepEqual(traits, [])
  assert.deepEqual(scopes, [{ scopePath: "", scope: { root: true } }])
})
