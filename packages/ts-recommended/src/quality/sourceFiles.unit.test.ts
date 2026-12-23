import assert from "node:assert/strict"
import { test } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import { sourceFiles } from "./sourceFiles.ts"

test("source files include ts and vue under the atom, skip tests and declarations, and are sorted", (t) => {
  const atom = "src/atom"
  const root = writeProject(t, {
    [`${atom}/main.ts`]: "export const main = 1\n",
    [`${atom}/typing.ts`]: "export type Id = string\n",
    [`${atom}/index.ts`]: "export { main } from \"./main.ts\"\n",
    [`${atom}/main.vue`]: "<template><p>Hi</p></template>\n",
    [`${atom}/internal/helper.ts`]: "export const help = 1\n",
    [`${atom}/unit.test.ts`]: "export const unit = 1\n",
    [`${atom}/extra.test.ts`]: "export const extra = 1\n",
    [`${atom}/internal/unit.test.ts`]: "export const inner = 1\n",
    [`${atom}/int.test.ts`]: "export const integration = 1\n",
    [`${atom}/int.test/pay.ts`]: "export const pay = 1\n",
    [`${atom}/int.test/nested/more.ts`]: "export const more = 1\n",
    [`${atom}/internal/int.test/hidden.ts`]: "export const hidden = 1\n",
    [`${atom}/types.d.ts`]: "export type Hidden = string\n",
    [`${atom}/internal/helper.d.ts`]: "export type Inner = string\n",
    [`${atom}/_main.old.ts`]: "export const old = 1\n",
    [`${atom}/_main.old.vue`]: "<template><p>Old</p></template>\n",
    [`${atom}/internal/_main.old.ts`]: "export const older = 1\n",
    [`${atom}/readme.md`]: "notes\n",
    "src/other/main.ts": "export const outside = 1\n",
  })
  assert.deepEqual(sourceFiles(root, atom), [
    `${atom}/index.ts`,
    `${atom}/internal/helper.ts`,
    `${atom}/main.ts`,
    `${atom}/main.vue`,
    `${atom}/typing.ts`,
  ])
})

test("a folder that holds only tests, declarations, and saved originals has no source files", (t) => {
  const atom = "src/empty"
  const root = writeProject(t, {
    [`${atom}/unit.test.ts`]: "export const unit = 1\n",
    [`${atom}/int.test/pay.ts`]: "export const pay = 1\n",
    [`${atom}/types.d.ts`]: "export type Hidden = string\n",
    [`${atom}/_main.old.ts`]: "export const old = 1\n",
    [`${atom}/readme.md`]: "notes\n",
  })
  assert.deepEqual(sourceFiles(root, atom), [])
})
