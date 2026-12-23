import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import type { ContentEntry } from "@bloupdev/core"
import { listenBond, renderBond, type Bond, type ShapeData, type SourceSpan } from "@bloupdev/ts-recommended"
import { writeProject } from "../testing/writeProject.ts"
import vueComponentTrait from "../traits/vueComponent.ts"
import { vueBonds } from "./vueBonds.ts"

const parentAtom = "packages/app/src/domains/parent"
const parentFile = `${parentAtom}/main.vue`
const childAtom = "packages/app/src/domains/child"

function component(script: string, template: string): string {
  return `<script setup lang="ts">\n${script}\n</script>\n<template>\n${template}\n</template>\n`
}

function project(t: TestContext, source: string, files: Record<string, string> = {}): string {
  return writeProject(t, {
    [`${childAtom}/main.vue`]: "<template><span /></template>\n",
    [parentFile]: source,
    ...files,
  })
}

function bondsOf(root: string, source: string): Bond[] {
  return vueBonds({ root, atom: parentAtom, source })
}

function at(source: string, snippet: string, from = 0): SourceSpan {
  const start = source.indexOf(snippet, from)
  assert.notEqual(start, -1)
  return { file: parentFile, start, end: start + snippet.length }
}

test("a rendered imported child gives one render bond", (t) => {
  const source = component('import Cart from "../child/main.vue"', "  <Cart />")
  const root = project(t, source)
  assert.deepEqual(bondsOf(root, source), [
    renderBond({ from: parentAtom, to: childAtom, at: at(source, "<Cart") }),
  ])
})

test("two renders of one child give two render bonds", (t) => {
  const source = component('import Cart from "../child/main.vue"', "  <Cart />\n  <Cart></Cart>")
  const root = project(t, source)
  const first = at(source, "<Cart")
  const second = at(source, "<Cart", first.end)
  assert.deepEqual(bondsOf(root, source), [
    renderBond({ from: parentAtom, to: childAtom, at: first }),
    renderBond({ from: parentAtom, to: childAtom, at: second }),
  ])
  assert.notEqual(first.start, second.start)
})

test("an @event gives a listen bond with the event name", (t) => {
  const source = component('import Cart from "../child/main.vue"', '  <Cart @vote="cast" />')
  const root = project(t, source)
  assert.deepEqual(bondsOf(root, source), [
    renderBond({ from: parentAtom, to: childAtom, at: at(source, "<Cart") }),
    listenBond({ from: parentAtom, to: childAtom, event: "vote", at: at(source, '@vote="cast"') }),
  ])
})

test("a kebab-case tag resolves to the PascalCase import", (t) => {
  const listAtom = "packages/app/src/domains/list"
  const source = component('import CartList from "../list/main.vue"', "  <cart-list />")
  const root = project(t, source, { [`${listAtom}/main.vue`]: "<template><span /></template>\n" })
  assert.deepEqual(bondsOf(root, source), [
    renderBond({ from: parentAtom, to: listAtom, at: at(source, "<cart-list") }),
  ])
})

test("a native element and its @click give no bond", (t) => {
  const source = component(
    'import Cart from "../child/main.vue"',
    '  <!-- <Cart @vote="cast" /> -->\n  <div @click="go"><button @click="go">Go</button></div>',
  )
  const root = project(t, source)
  assert.deepEqual(bondsOf(root, source), [])
})

test("a child that is not imported gives no bond", (t) => {
  const source = component("const cast = () => 1", '  <Cart @vote="cast" />')
  const root = project(t, source)
  assert.deepEqual(bondsOf(root, source), [])
})

test("the vue-component trait appends the render bond", async (t) => {
  const source = component('import Cart from "../child/main.vue"', "  <Cart />")
  const root = project(t, source)
  const content: ContentEntry[] = [{ path: { path: parentFile, type: "file" }, text: source }]
  const result = await vueComponentTrait.check({
    path: { path: parentAtom, type: "folder" },
    content,
    root,
    checkTrait: async () => undefined,
  })
  assert.equal(result[0], true)
  const bonds = (result[1] as ShapeData).bonds
  assert.deepEqual(bonds, [
    renderBond({ from: parentAtom, to: childAtom, at: at(source, "<Cart") }),
  ])
})
