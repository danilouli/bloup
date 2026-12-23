import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import type { ContentEntry } from "@bloupdev/core"
import { callBond, storeAccessBond, type Bond, type ShapeData, type SourceSpan } from "@bloupdev/ts-recommended"
import { writeProject } from "../testing/writeProject.ts"
import { vueFunctionTrait as functionTrait } from "../traits/vueComponent.ts"
import { storeBonds, storeBondsInText } from "./storeBonds.ts"

const consumerAtom = "packages/app/src/domains/consumer"
const consumerFile = `${consumerAtom}/main.ts`
const storeAtom = "packages/app/src/domains/store"
const storeFile = `${storeAtom}/main.ts`

const storeSource = `export function useCart() {
  return { total: 1, add(value: number) { return value } }
}

export function storeToRefs<T>(store: T): T {
  return store
}
`

function source(file: string, text: string): ContentEntry {
  return { path: { path: file, type: "file" }, text }
}

function tsconfig(): string {
  return JSON.stringify({
    compilerOptions: {
      target: "ES2022",
      module: "ESNext",
      moduleResolution: "Bundler",
      strict: true,
      noEmit: true,
      skipLibCheck: true,
    },
    include: ["packages/**/*.ts"],
  })
}

function project(t: TestContext, files: Record<string, string>, withConfig = true): string {
  return writeProject(t, {
    "package.json": JSON.stringify({ private: true, type: "module" }),
    ...(withConfig ? { "tsconfig.json": tsconfig() } : {}),
    [storeFile]: storeSource,
    ...files,
  })
}

function read(root: string, text: string, file = consumerFile): Bond[] {
  return storeBonds({ root, atom: consumerAtom, content: [source(file, text)] })
}

function span(file: string, text: string, snippet: string): SourceSpan {
  const start = text.indexOf(snippet)
  assert.notEqual(start, -1)
  return { file, start, end: start + snippet.length }
}

test("useX() then a property read and a call give two store-access bonds", (t) => {
  const text = `import { useCart } from "../store/main.ts"
const store = useCart()
store.total
store.add(1)
`
  const root = project(t, { [consumerFile]: text })
  const bonds = read(root, text)
  assert.deepEqual(bonds, [
    storeAccessBond({ from: consumerAtom, to: storeAtom, member: "total", at: span(consumerFile, text, "store.total") }),
    storeAccessBond({ from: consumerAtom, to: storeAtom, member: "add", at: span(consumerFile, text, "store.add(1)") }),
  ])
})

test("two reads of one member stay two bonds", (t) => {
  const text = `import { useCart } from "../store/main.ts"
const store = useCart()
store.total
store.total
`
  const root = project(t, { [consumerFile]: text })
  const bonds = read(root, text)
  const first = text.indexOf("store.total")
  const second = text.indexOf("store.total", first + 1)
  assert.deepEqual(bonds.map((bond) => bond.at.start), [first, second])
  for (const bond of bonds) {
    assert.equal(bond.kind, "store-access")
    if (bond.kind === "store-access") assert.equal(bond.metadata.member, "total")
  }
  assert.notEqual(bonds[0]?.id, bonds[1]?.id)
})

test("storeToRefs destructuring and a refs property are followed", (t) => {
  const text = `import { storeToRefs, useCart } from "../store/main.ts"
const { total } = storeToRefs(useCart())
void total
const toRefs = storeToRefs(useCart())
toRefs.total
`
  const root = project(t, { [consumerFile]: text })
  const ident = text.indexOf("void total") + "void ".length
  assert.deepEqual(read(root, text), [
    storeAccessBond({
      from: consumerAtom,
      to: storeAtom,
      member: "total",
      at: { file: consumerFile, start: ident, end: ident + "total".length },
    }),
    storeAccessBond({ from: consumerAtom, to: storeAtom, member: "total", at: span(consumerFile, text, "toRefs.total") }),
  ])
})

test("a dynamic store key gives no bond", (t) => {
  const text = `import { useCart } from "../store/main.ts"
const store = useCart()
const key = "total"
store[key]
store["total"]
store[key]()
`
  const root = project(t, { [consumerFile]: text })
  assert.deepEqual(read(root, text), [])
})

test("a local object gives no bond", (t) => {
  const text = `const store = { total: 1, add(value: number) { return value } }
store.total
store.add(1)
`
  const root = project(t, { [consumerFile]: text })
  assert.deepEqual(read(root, text), [])
})

test("a shadowed local object does not record the inner member", (t) => {
  const text = `import { useCart } from "../store/main.ts"
const store = useCart()
{
  const store = { total: 1, add(value: number) { return value } }
  store.total
}
store.add(1)
`
  const root = project(t, { [consumerFile]: text })
  assert.deepEqual(read(root, text), [
    storeAccessBond({ from: consumerAtom, to: storeAtom, member: "add", at: span(consumerFile, text, "store.add(1)") }),
  ])
})

test("the same member use is recorded once", (t) => {
  const text = `import { useCart } from "../store/main.ts"
const store = useCart()
store.total
`
  const root = project(t, { [consumerFile]: text })
  const entry = source(consumerFile, text)
  const bonds = storeBonds({ root, atom: consumerAtom, content: [entry, entry] })
  assert.deepEqual(bonds, [
    storeAccessBond({ from: consumerAtom, to: storeAtom, member: "total", at: span(consumerFile, text, "store.total") }),
  ])
})

test("a direct test file gives no store bond", (t) => {
  const text = `import { useCart } from "../store/main.ts"
const store = useCart()
store.total
`
  const testFile = `${consumerAtom}/unit.test.ts`
  const root = project(t, { [testFile]: text })
  assert.deepEqual(read(root, text, testFile), [])
})

test("a useX declared outside an atom records the declaration file", (t) => {
  const loose = "packages/app/loose.ts"
  const text = `import { useCart } from "../../../loose.ts"
const store = useCart()
store.total
`
  const root = project(t, {
    [loose]: "export function useCart() {\n  return { total: 1 }\n}\n",
    [consumerFile]: text,
  })
  assert.deepEqual(read(root, text), [
    storeAccessBond({ from: consumerAtom, to: loose, member: "total", at: span(consumerFile, text, "store.total") }),
  ])
})

test("a project without tsconfig.json gives no store bond", (t) => {
  const text = `import { useCart } from "../store/main.ts"
const store = useCart()
store.total
`
  const root = project(t, { [consumerFile]: text }, false)
  assert.deepEqual(read(root, text), [])
})

test("the function trait appends a store-access bond beside the call", async (t) => {
  const text = `import { useCart } from "../store/main.ts"
const store = useCart()
store.total
`
  const root = project(t, { [consumerFile]: text })
  const result = await functionTrait.check({
    path: { path: consumerAtom, type: "folder" },
    content: [source(consumerFile, text)],
    root,
    checkTrait: async () => undefined,
  })
  assert.equal(result[0], true)
  const bonds = (result[1] as ShapeData).bonds
  assert.deepEqual(bonds, [
    callBond({ from: consumerAtom, to: storeAtom, at: span(consumerFile, text, "useCart()") }),
    storeAccessBond({ from: consumerAtom, to: storeAtom, member: "total", at: span(consumerFile, text, "store.total") }),
  ])
})

const widgetAtom = "packages/app/src/domains/widget"
const widgetVue = `${widgetAtom}/main.vue`
const looseStore = "packages/app/src/domains/store.ts"

function vueScript(lang: string | undefined, script: string): { vue: string; offset: number } {
  const open = lang === undefined ? "<script>" : `<script setup lang="${lang}">`
  const vue = `<template>\n  <p />\n</template>\n${open}\n${script}</script>\n`
  const offset = vue.indexOf(script)
  assert.notEqual(offset, -1)
  assert.notEqual(offset, 0)
  return { vue, offset }
}

test("a vue script setup useCart read and call give two store-access bonds on the vue file", (t) => {
  const script = [
    "import { useCart } from \"../store.ts\"",
    "const store = useCart()",
    "store.total",
    "store.add(1)",
    "",
  ].join("\n")
  const { vue, offset } = vueScript("ts", script)
  const root = project(t, { [looseStore]: storeSource, [widgetVue]: vue })
  assert.notEqual(vue.indexOf("store.total"), 0)
  assert.deepEqual(storeBondsInText({ root, atom: widgetAtom, file: widgetVue, text: script, lang: "ts", offset }), [
    storeAccessBond({ from: widgetAtom, to: looseStore, member: "total", at: span(widgetVue, vue, "store.total") }),
    storeAccessBond({ from: widgetAtom, to: looseStore, member: "add", at: span(widgetVue, vue, "store.add(1)") }),
  ])
})

test("a javascript vue script gives a store-access bond on the vue file", (t) => {
  const script = [
    "import { useCart } from \"../store.ts\"",
    "const store = useCart()",
    "store.total",
    "",
  ].join("\n")
  const { vue, offset } = vueScript(undefined, script)
  const root = project(t, { [looseStore]: storeSource, [widgetVue]: vue })
  assert.deepEqual(storeBondsInText({ root, atom: widgetAtom, file: widgetVue, text: script, lang: "js", offset }), [
    storeAccessBond({ from: widgetAtom, to: looseStore, member: "total", at: span(widgetVue, vue, "store.total") }),
  ])
})

test("a tsx vue script gives a store-access bond for a read inside jsx", (t) => {
  const script = [
    "import { useCart } from \"../store.ts\"",
    "const store = useCart()",
    "const view = <span>{store.total}</span>",
    "",
  ].join("\n")
  const { vue, offset } = vueScript("tsx", script)
  const root = project(t, { [looseStore]: storeSource, [widgetVue]: vue })
  assert.deepEqual(storeBondsInText({ root, atom: widgetAtom, file: widgetVue, text: script, lang: "tsx", offset }), [
    storeAccessBond({ from: widgetAtom, to: looseStore, member: "total", at: span(widgetVue, vue, "store.total") }),
  ])
})
