import assert from "node:assert/strict"
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import type { TraitMatch, TraitsMapMemory } from "@bloupdev/core"
import { git } from "../testing/git.ts"
import { writeProject } from "../testing/writeProject.ts"
import { selectChangedDomains } from "./selectDomains.ts"

function held(): TraitMatch {
  return [true, {}]
}

function memory(domains: readonly string[], atoms: readonly string[] = []): TraitsMapMemory {
  const stored: TraitsMapMemory = new Map()
  for (const domain of domains) stored.set(domain, new Map([["domain", held()]]))
  for (const atom of atoms) stored.set(atom, new Map([["function", held()]]))
  return stored
}

function committed(t: TestContext, files: Record<string, string>): string {
  const root = writeProject(t, files)
  git(root, ["init", "-b", "main"])
  git(root, ["add", "-A"])
  git(root, ["commit", "-m", "base"])
  return root
}

function change(root: string, file: string): void {
  const absolute = path.join(root, file)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, "export const changed = 1\n")
}

test("a changed atom selects its nearest domain", (t) => {
  const cart = "src/domains/cart"
  const pay = "src/domains/pay"
  const choose = `${cart}/choose`
  const root = committed(t, {
    [`${cart}/index.ts`]: "export const cart = 1\n",
    [`${choose}/main.ts`]: "export const choose = 1\n",
    [`${pay}/index.ts`]: "export const pay = 1\n",
  })
  change(root, `${choose}/main.ts`)
  assert.deepEqual(selectChangedDomains({
    root,
    base: "HEAD",
    memory: memory([cart, pay], [choose]),
  }), [cart])
})

test("a changed scenarios.yml or int.test.ts selects the domain", (t) => {
  const cart = "src/domains/cart"
  const scenarios = committed(t, {
    [`${cart}/index.ts`]: "export const cart = 1\n",
    [`${cart}/scenarios.yml`]: "scenarios: []\n",
    [`${cart}/int.test.ts`]: "test(\"cart\", () => {})\n",
  })
  change(scenarios, `${cart}/scenarios.yml`)
  assert.deepEqual(selectChangedDomains({ root: scenarios, base: "HEAD", memory: memory([cart]) }), [cart])
  const tests = committed(t, {
    [`${cart}/index.ts`]: "export const cart = 1\n",
    [`${cart}/int.test.ts`]: "test(\"cart\", () => {})\n",
  })
  change(tests, `${cart}/int.test.ts`)
  assert.deepEqual(selectChangedDomains({ root: tests, base: "HEAD", memory: memory([cart]) }), [cart])
})

test("two changed files in one domain select it once", (t) => {
  const cart = "src/domains/cart"
  const pay = "src/domains/pay"
  const choose = `${cart}/choose`
  const refund = `${cart}/refund`
  const root = committed(t, {
    [`${choose}/main.ts`]: "export const choose = 1\n",
    [`${refund}/main.ts`]: "export const refund = 1\n",
    [`${cart}/scenarios.yml`]: "scenarios: []\n",
    [`${pay}/make/main.ts`]: "export const pay = 1\n",
  })
  change(root, `${choose}/main.ts`)
  change(root, `${cart}/scenarios.yml`)
  change(root, `${pay}/make/main.ts`)
  assert.deepEqual(selectChangedDomains({
    root,
    base: "HEAD",
    memory: memory([cart, pay], [choose, refund, `${pay}/make`]),
  }), [cart, pay])
})

test("a file outside a domain selects nothing", (t) => {
  const root = committed(t, {
    "README.md": "notes\n",
    "src/choose/main.ts": "export const choose = 1\n",
  })
  change(root, "README.md")
  change(root, "src/choose/main.ts")
  assert.deepEqual(selectChangedDomains({
    root,
    base: "HEAD",
    memory: memory([], ["src/choose"]),
  }), [])
})
