import assert from "node:assert/strict"
import { test } from "node:test"
import type { ContentEntry } from "@bloupdev/core"
import type { ShapeData } from "@bloupdev/ts-recommended"
import { writeProject } from "../testing/writeProject.ts"
import { createReachableCriticalTrait } from "./reachableCritical.ts"
import schemaTrait from "./schema.ts"
import fullstackTraits from "./index.ts"

function childFile(folder: string, name: string): ContentEntry {
  return { path: { path: `${folder}/${name}`, type: "file" }, text: "" }
}

test("fullstackShapeTraits lists function, schema, types, constants, and domain", () => {
  assert.deepEqual(fullstackTraits.map((trait) => trait.name), [
    "function",
    "schema",
    "types",
    "constants",
    "domain",
  ])
})

test("schemaTrait holds on schema.json and reports missing typing.ts/index.ts and stray files", async () => {
  const folder = "src/idea"
  const missing = await schemaTrait.check({
    path: { path: folder, type: "folder" },
    content: [childFile(folder, "schema.json")],
    root: process.cwd(),
    checkTrait: async () => undefined,
  })
  assert.equal(missing[0], true)
  assert.deepEqual((missing[1] as ShapeData).missing, ["typing.ts", "index.ts"])

  const noSchema = await schemaTrait.check({
    path: { path: folder, type: "folder" },
    content: [childFile(folder, "index.ts")],
    root: process.cwd(),
    checkTrait: async () => undefined,
  })
  assert.deepEqual(noSchema, [false, { executionKind: "none" }, ["no schema.json"]])
})

test("createReachableCriticalTrait marks open extension files imported at runtime by locked code", async (t) => {
  const root = writeProject(t, {
    "package.json": JSON.stringify({
      private: true,
      type: "module",
      workspaces: ["packages/core/extensions", "packages/drivers/*"],
    }),
    "packages/core/extensions/package.json": JSON.stringify({
      name: "@demo/core-extensions",
      type: "module",
      exports: { ".": "./src/index.ts" },
    }),
    "packages/core/extensions/src/index.ts": 'export { used } from "./used.ts"\nexport { unused } from "./unused.ts"\n',
    "packages/core/extensions/src/used.ts": "export function used(): number { return 1 }\n",
    "packages/core/extensions/src/unused.ts": "export function unused(): number { return 2 }\n",
    "packages/drivers/http/package.json": JSON.stringify({
      name: "@demo/driver-http",
      type: "module",
      exports: { ".": "./src/index.ts" },
    }),
    "packages/drivers/http/src/index.ts": 'import { used } from "@demo/core-extensions"\nexport const n = used()\n',
  })
  const trait = createReachableCriticalTrait()
  const reached = await trait.check({
    path: { path: "packages/core/extensions/src/used.ts", type: "file" },
    content: [{ path: { path: "packages/core/extensions/src/used.ts", type: "file" }, text: "" }],
    root,
    checkTrait: async () => undefined,
  })
  assert.deepEqual(reached, [true, { mode: "locked", reason: "reachable-from", typeOnlyExempt: true }])

  const notReached = await trait.check({
    path: { path: "packages/core/extensions/src/unused.ts", type: "file" },
    content: [{ path: { path: "packages/core/extensions/src/unused.ts", type: "file" }, text: "" }],
    root,
    checkTrait: async () => undefined,
  })
  assert.equal(notReached[0], false)
})
