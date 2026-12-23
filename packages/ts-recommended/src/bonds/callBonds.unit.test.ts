import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import type { ContentEntry } from "@bloupdev/core"
import { writeProject } from "../testing/writeProject.ts"
import { callBond } from "./bondId.ts"
import { callBonds } from "./callBonds.ts"
import type { Bond } from "./typing.ts"

const callerAtom = "packages/app/src/domains/caller"
const callerFile = `${callerAtom}/main.ts`
const targetAtom = "packages/app/src/domains/target"

function source(file: string, text: string): ContentEntry {
  return { path: { path: file, type: "file" }, text }
}

function project(t: TestContext, files: Record<string, string>): string {
  return writeProject(t, {
    "package.json": JSON.stringify({ private: true, workspaces: ["packages/*"] }),
    ...files,
  })
}

function bondsFrom(root: string, text: string, file = callerFile, extra: ContentEntry[] = []): Bond[] {
  return callBonds({ root, atom: callerAtom, content: [...extra, source(file, text)] })
}

function targetFiles(): Record<string, string> {
  return {
    [`${targetAtom}/main.ts`]: "export function ping() {}\n",
    [`${targetAtom}/index.ts`]: "export { ping } from \"./main.ts\"\n",
  }
}

test("a relative import and call records one call bond at the call span", (t) => {
  const text = 'import { ping as pong } from "../target"\npong(1)\n'
  const root = project(t, { ...targetFiles(), [callerFile]: text })
  const bonds = bondsFrom(root, text, callerFile, [{ path: { path: `${callerAtom}/internal`, type: "folder" } }])
  const start = text.indexOf("pong(1)")
  const end = start + "pong(1)".length
  assert.equal(bonds.length, 1)
  const bond = bonds[0]
  assert.equal(bond?.kind, "call")
  assert.equal(bond?.from, callerAtom)
  assert.equal(bond?.to, targetAtom)
  assert.deepEqual(bond?.metadata, {})
  assert.deepEqual(bond?.at, { file: callerFile, start, end })
  assert.equal(bond?.id, callBond({ from: callerAtom, to: targetAtom, at: { file: callerFile, start, end } }).id)
})

test("a package import resolves through its exports", (t) => {
  const libAtom = "packages/lib/src/domains/target"
  const text = 'import { ping } from "@bloup/lib/ping"\nping(1)\n'
  const root = project(t, {
    "packages/lib/package.json": JSON.stringify({
      name: "@bloup/lib",
      type: "module",
      exports: { "./ping": { import: "./src/domains/target/main.ts" } },
    }),
    [`${libAtom}/main.ts`]: "export function ping() {}\n",
    [callerFile]: text,
  })
  const bonds = bondsFrom(root, text)
  assert.equal(bonds.length, 1)
  assert.equal(bonds[0]?.kind, "call")
  assert.equal(bonds[0]?.to, libAtom)
  assert.equal(bonds[0]?.from, callerAtom)
})

test("a package import whose export subpath is missing gives no bond", (t) => {
  const text = 'import { ping } from "@bloup/lib"\nping(1)\n'
  const root = project(t, {
    "packages/lib/package.json": JSON.stringify({
      name: "@bloup/lib",
      exports: { "./other": "./src/domains/target/main.ts" },
    }),
    "packages/lib/src/domains/target/main.ts": "export function ping() {}\n",
    [callerFile]: text,
  })
  assert.deepEqual(bondsFrom(root, text), [])
})

test("a local function call gives no bond", (t) => {
  const text = 'import { ping } from "../target"\nfunction local() { return 1 }\nlocal()\n'
  const root = project(t, { ...targetFiles(), [callerFile]: text })
  assert.deepEqual(bondsFrom(root, text), [])
})

test("a type-only import gives no bond", (t) => {
  const text = 'import type { ping } from "../target"\nping(1)\n'
  const root = project(t, { ...targetFiles(), [callerFile]: text })
  assert.deepEqual(bondsFrom(root, text), [])
})

test("a type-only named element gives no bond", (t) => {
  const text = 'import { type ping } from "../target"\nping(1)\n'
  const root = project(t, { ...targetFiles(), [callerFile]: text })
  assert.deepEqual(bondsFrom(root, text), [])
})

test("an external module call gives no bond", (t) => {
  const text = 'import { readFileSync } from "node:fs"\nreadFileSync("x")\n'
  const root = project(t, { [callerFile]: text })
  assert.deepEqual(bondsFrom(root, text), [])
})

test("a call whose file is not inside an atom gives no bond", (t) => {
  const text = 'import { ping } from "../../../loose"\nping(1)\n'
  const root = project(t, { "packages/app/loose.ts": "export function ping() {}\n", [callerFile]: text })
  assert.deepEqual(bondsFrom(root, text), [])
})

test("two calls of the same target at different spans give two bonds", (t) => {
  const text = 'import { ping as pong } from "../target"\npong(1)\npong(2)\n'
  const root = project(t, { ...targetFiles(), [callerFile]: text })
  const bonds = bondsFrom(root, text)
  const first = text.indexOf("pong(1)")
  const second = text.indexOf("pong(2)")
  assert.deepEqual(bonds.map((bond) => bond.at.start), [first, second])
  assert.equal(bonds[0]?.to, targetAtom)
  assert.equal(bonds[1]?.to, targetAtom)
  assert.notEqual(bonds[0]?.id, bonds[1]?.id)
})

test("the same call span is recorded once", (t) => {
  const text = 'import { ping as pong } from "../target"\npong(1)\n'
  const root = project(t, { ...targetFiles(), [callerFile]: text })
  const entry = source(callerFile, text)
  const bonds = callBonds({ root, atom: callerAtom, content: [entry, entry] })
  assert.equal(bonds.length, 1)
})

test("bonds sort by target, then file, then start", (t) => {
  const text = 'import { ping } from "../zeta/main"\nimport { pong } from "../alpha/main"\nping(1)\npong(2)\n'
  const alpha = "packages/app/src/domains/alpha"
  const zeta = "packages/app/src/domains/zeta"
  const indexFile = `${callerAtom}/index.ts`
  const indexText = 'import { ping as pong } from "../target"\npong(1)\n'
  const root = project(t, {
    ...targetFiles(),
    [`${alpha}/main.ts`]: "export function pong() {}\n",
    [`${zeta}/main.ts`]: "export function ping() {}\n",
    [callerFile]: text,
    [indexFile]: indexText,
  })
  const bonds = callBonds({
    root,
    atom: callerAtom,
    content: [source(callerFile, text), source(indexFile, indexText)],
  })
  assert.deepEqual(bonds.map((bond) => bond.to), [alpha, targetAtom, zeta])
  assert.equal(bonds[1]?.at.file, indexFile)
})

test("a namespace property call is a bond and a named property call is not", (t) => {
  const namespace = 'import * as target from "../target/main"\ntarget.ping(1)\n'
  const named = 'import { ping } from "../target/main"\nping.now(1)\n'
  const root = project(t, {
    [`${targetAtom}/main.ts`]: "export function ping() {}\n",
    [callerFile]: namespace,
    [`${callerAtom}/index.ts`]: named,
  })
  const namespaceBonds = bondsFrom(root, namespace)
  const namedBonds = bondsFrom(root, named, `${callerAtom}/index.ts`)
  assert.equal(namespaceBonds.length, 1)
  assert.equal(namespaceBonds[0]?.to, targetAtom)
  assert.equal(namespaceBonds[0]?.at.start, namespace.indexOf("target.ping(1)"))
  assert.deepEqual(namedBonds, [])
})

test("a default import call and an optional call are bonds", (t) => {
  const text = 'import ping from "../target/main"\nping(1)\nping?.(2)\n'
  const root = project(t, { [`${targetAtom}/main.ts`]: "export default function ping() {}\n", [callerFile]: text })
  const bonds = bondsFrom(root, text)
  assert.deepEqual(bonds.map((bond) => bond.at.start), [text.indexOf("ping(1)"), text.indexOf("ping?.(2)")])
  assert.equal(bonds[1]?.at.end, text.indexOf("ping?.(2)") + "ping?.(2)".length)
})

test("a direct test file gives no bond", (t) => {
  const text = 'import { ping } from "../target"\nping(1)\n'
  const testFile = `${callerAtom}/unit.test.ts`
  const root = project(t, { ...targetFiles(), [testFile]: text })
  assert.deepEqual(bondsFrom(root, text, testFile), [])
})

test("a schema.json folder and a main.vue tsx file are atoms", (t) => {
  const schemaAtom = "packages/app/src/domains/stored"
  const viewAtom = "packages/app/src/domains/view"
  const text = 'import { read } from "../stored/read"\nimport { show } from "../view/widget"\nread(1)\nshow(2)\n'
  const root = project(t, {
    [`${schemaAtom}/schema.json`]: "{}\n",
    [`${schemaAtom}/read.ts`]: "export function read() {}\n",
    [`${viewAtom}/main.vue`]: "<template></template>\n",
    [`${viewAtom}/widget.tsx`]: "export function show() {}\n",
    [callerFile]: text,
  })
  const bonds = bondsFrom(root, text)
  assert.deepEqual(bonds.map((bond) => [bond.to, bond.at.start]), [
    [schemaAtom, text.indexOf("read(1)")],
    [viewAtom, text.indexOf("show(2)")],
  ])
})
