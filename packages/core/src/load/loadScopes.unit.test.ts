import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import type { Scope } from "../contracts.ts"
import { writeProject } from "../testing/writeProject.ts"
import { loadScopes } from "./loadScopes.ts"
import { scanTree } from "./scanTree.ts"

async function load(t: TestContext, files: Record<string, string>, traitNames: string[] = ["pure", "vue", "domain"]) {
  const root = writeProject(t, files)
  return loadScopes(root, scanTree(root, () => undefined), traitNames)
}

const rootObject = "export default { root: true, traits: [\"pure\", \"vue\"], autoIgnoreDirectFolderAtomFiles: true, check: () => [true] }\n"

test("scopes are returned by scopePath, the root first with an empty scopePath", async (t) => {
  const scopes = await load(t, {
    "bloup.scope.ts": rootObject,
    "src/ui/bloup.scope.ts": "export default { traits: [\"vue\"] }\n",
    "src/bloup.scope.ts": "export default { traits: [\"pure\"] }\n",
  })
  assert.deepEqual(scopes.map((entry) => entry.scopePath), ["", "src", "src/ui"])
})

test("a root function is called with no parent", async (t) => {
  const scopes = await load(t, { "bloup.scope.ts": "export default (parent) => ({ root: true, traits: parent === undefined ? [\"pure\"] : [] })\n" })
  assert.deepEqual(scopes[0]?.scope.traits, ["pure"])
})

test("a nested object is used as written and does not inherit its parent", async (t) => {
  const scopes = await load(t, { "bloup.scope.ts": rootObject, "src/ui/bloup.scope.ts": "export default { traits: [\"vue\"] }\n" })
  const nested: Scope | undefined = scopes[1]?.scope
  assert.deepEqual(nested, { traits: ["vue"] })
})

test("a nested function receives the nearest ancestor's scope", async (t) => {
  const scopes = await load(t, {
    "bloup.scope.ts": rootObject,
    "src/bloup.scope.ts": "export default { traits: [\"domain\"] }\n",
    "src/ui/forms/bloup.scope.ts": "export default (parent) => ({ ...parent, traits: [...parent.traits, \"vue\"] })\n",
  })
  assert.deepEqual(scopes.map((entry) => entry.scope.traits), [["pure", "vue"], ["domain"], ["domain", "vue"]])
})

test("a missing root scope stops the load", async (t) => {
  await assert.rejects(load(t, { "src/bloup.scope.ts": "export default {}\n" }), /^Error: bloup\.scope\.ts: the root scope is missing$/)
})

test("a root scope without root: true stops the load", async (t) => {
  await assert.rejects(load(t, { "bloup.scope.ts": "export default { traits: [] }\n" }), /bloup\.scope\.ts: the root scope must set root: true/)
})

test("a nested root: true stops the load, from an object or a function", async (t) => {
  await assert.rejects(
    load(t, { "bloup.scope.ts": rootObject, "src/bloup.scope.ts": "export default { root: true }\n" }),
    /src\/bloup\.scope\.ts: only the root scope can set root: true/,
  )
  await assert.rejects(
    load(t, { "bloup.scope.ts": rootObject, "lib/bloup.scope.ts": "export default (parent) => parent\n" }),
    /lib\/bloup\.scope\.ts: only the root scope can set root: true/,
  )
})

test("an unknown trait name stops the load", async (t) => {
  await assert.rejects(
    load(t, { "bloup.scope.ts": rootObject, "src/bloup.scope.ts": "export default { traits: [\"store\"] }\n" }),
    /src\/bloup\.scope\.ts: unknown trait "store"/,
  )
})

test("a default export that is neither an object nor a function stops the load", async (t) => {
  await assert.rejects(load(t, { "bloup.scope.ts": "export default 3\n" }), /bloup\.scope\.ts: the default export must be a scope object/)
})
