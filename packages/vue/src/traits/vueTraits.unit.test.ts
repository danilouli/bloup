import assert from "node:assert/strict"
import { test } from "node:test"
import type { ContentEntry } from "@bloupdev/core"
import { listenBond, portCallBond, renderBond, storeAccessBond, type ShapeData } from "@bloupdev/ts-recommended"
import { writeProject } from "../testing/writeProject.ts"
import { vueComponentTrait } from "./vueComponent.ts"
import { vuePortBondsInText } from "../bonds/vuePortBonds.ts"

const widgetAtom = "packages/app/src/domains/widget"
const widgetVue = `${widgetAtom}/main.vue`
const widgetStore = "packages/app/src/domains/store.ts"
const widgetPort = "packages/core/domain/ports.ts"
const widgetChild = "packages/app/src/domains/child"

const fixtureConfig = JSON.stringify({
  compilerOptions: {
    strict: true,
    target: "ESNext",
    module: "ESNext",
    moduleResolution: "Bundler",
    noEmit: true,
    skipLibCheck: true,
  },
  include: ["**/*.ts"],
})

function sourceFile(folder: string, name: string, text: string): ContentEntry {
  return { path: { path: `${folder}/${name}`, type: "file" }, text }
}

function vueSpan(source: string, snippet: string) {
  const start = source.indexOf(snippet)
  assert.notEqual(start, -1)
  return { file: widgetVue, start, end: start + snippet.length }
}

test("vue-component declares vue mutator, coverage, and extracts render, listen, store, and port bonds", async (t) => {
  assert.equal(vueComponentTrait.name, "vue-component")
  assert.equal(vueComponentTrait.mutator, "vue")
  assert.equal(vueComponentTrait.coverage, true)
  const vue = [
    "<template>",
    '  <Cart @vote="cast" />',
    "</template>",
    '<script setup lang="ts">',
    'import { useCart } from "../store.ts"',
    'import Cart from "../child/main.vue"',
    'import type { Rounds } from "../../../../core/domain/ports.ts"',
    "const props = defineProps<{ rounds: Rounds }>()",
    "const store = useCart()",
    "store.total",
    'props.rounds.castVote("a")',
    "</script>",
    "",
  ].join("\n")
  const root = writeProject(t, {
    "tsconfig.json": fixtureConfig,
    [widgetStore]: "export function useCart() { return { total: 1 } }\n",
    [widgetPort]: "export interface Rounds { castVote(roundId: string): void }\n",
    [`${widgetChild}/main.vue`]: "<template><span /></template>\n",
    [`${widgetAtom}/index.ts`]: "",
    [widgetVue]: vue,
  })
  const result = await vueComponentTrait.check({
    path: { path: widgetAtom, type: "folder" },
    content: [sourceFile(widgetAtom, "main.vue", vue), sourceFile(widgetAtom, "index.ts", ""), sourceFile(widgetAtom, "unit.test.ts", "")],
    root,
    checkTrait: async () => undefined,
  })
  assert.equal(result[0], true)
  const data = result[1] as ShapeData
  assert.deepEqual(data.bonds, [
    renderBond({ from: widgetAtom, to: widgetChild, at: vueSpan(vue, "<Cart") }),
    listenBond({ from: widgetAtom, to: widgetChild, event: "vote", at: vueSpan(vue, '@vote="cast"') }),
    storeAccessBond({ from: widgetAtom, to: widgetStore, member: "total", at: vueSpan(vue, "store.total") }),
    portCallBond({ from: widgetAtom, to: widgetPort, member: "castVote", at: vueSpan(vue, 'props.rounds.castVote("a")') }),
  ])
})

test("vuePortBondsInText resolves defineProps port calls", (t) => {
  const call = 'props.rounds.castVote("a")'
  const script = `import type { Rounds } from "../../../../core/domain/ports.ts"\nconst props = defineProps<{ rounds: Rounds }>()\n${call}\n`
  const vue = `<template><p /></template>\n<script setup lang="ts">\n${script}</script>\n`
  const offset = vue.indexOf(script)
  const root = writeProject(t, {
    "tsconfig.json": fixtureConfig,
    [widgetPort]: "export interface Rounds { castVote(roundId: string): void }\n",
    [widgetVue]: vue,
  })
  const bonds = vuePortBondsInText({ root, atom: widgetAtom, file: widgetVue, text: script, lang: "ts", offset })
  assert.equal(bonds.length, 1)
  assert.equal(bonds[0]?.kind, "port-call")
  assert.equal(bonds[0]?.to, widgetPort)
})
