import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import type { AnyTrait, Scope } from "../contracts.ts"
import { scanTree } from "../load/scanTree.ts"
import { holds, trait } from "../testing/trait.ts"
import { writeProject } from "../testing/writeProject.ts"
import { runTraitPass } from "./traitPass.ts"

const files = {
  "src/cart/index.ts": "",
  "src/cart/apply.ts": "",
  "src/cart/pricing/quote.ts": "",
  "src/utils/format.ts": "",
}

function pass(t: TestContext, traits: AnyTrait[], scope: Scope = { root: true }, extra: Record<string, string> = {}) {
  const root = writeProject(t, { ...files, ...extra })
  const scanned = scanTree(root, () => undefined)
  const run = runTraitPass({ root, traits, scopes: [{ scopePath: "", scope }], scanned, isIgnored: () => undefined, log: () => {} })
  return { root, run }
}

test("folder jobs run before file jobs, __ignored__ first on each path", async (t) => {
  const calls: string[] = []
  const record = (name: string) => ({ path }: { path: { path: string } }) => (calls.push(`${name} ${path.path}`), [false, {}, ["no"]] as [false, {}, string[]])
  const { run } = pass(t, [trait("pure", "file", record("pure")), trait("domain", "folder", record("domain")), trait("__ignored__", "file", record("__ignored__"))])
  await run
  const firstFile = calls.findIndex((call) => !call.startsWith("domain"))
  assert.ok(calls.slice(firstFile).every((call) => !call.startsWith("domain")))
  assert.deepEqual(calls.slice(firstFile, firstFile + 2), ["__ignored__ src/cart/apply.ts", "pure src/cart/apply.ts"])
})

test("with the flag on, a folder atom marks its direct files and drops their unstarted jobs", async (t) => {
  const calls: string[] = []
  const domain = trait("domain", "folder", async ({ path, checkTrait }) => {
    if (path.path !== "src/cart") return [false, {}, ["not a domain"]]
    await checkTrait("pure", "src/cart/apply.ts")
    return holds()
  })
  const pure = trait("pure", "file", ({ path }) => (calls.push(`pure ${path.path}`), holds()))
  const vue = trait("vue", "file", ({ path }) => (calls.push(`vue ${path.path}`), holds()))
  const memory = await pass(t, [domain, pure, vue], { root: true, autoIgnoreDirectFolderAtomFiles: true }).run

  assert.deepEqual(memory.get("src/cart/apply.ts")?.get("__ignored__"), [true, { parentAtomFolder: "src/cart" }])
  assert.deepEqual(memory.get("src/cart/apply.ts")?.get("pure"), [true, {}])
  assert.deepEqual(memory.get("src/cart/index.ts"), new Map([["__ignored__", [true, { parentAtomFolder: "src/cart" }]]]))
  assert.equal(calls.includes("vue src/cart/apply.ts"), false)
  assert.equal(calls.includes("pure src/cart/index.ts"), false)
  assert.ok(calls.includes("pure src/cart/pricing/quote.ts"))
  assert.ok(calls.includes("vue src/utils/format.ts"))
})

test("with the flag off, direct files of a folder atom run their traits", async (t) => {
  const memory = await pass(t, [trait("domain", "folder", holds), trait("pure", "file", holds)]).run
  assert.deepEqual(memory.get("src/cart/index.ts"), new Map([["pure", [true, {}]]]))
})

test("a __ignored__ already holding on a direct file is not replaced", async (t) => {
  const ignored = trait("__ignored__", "file", ({ path }) => (path.path === "src/cart/index.ts" ? [true, { mine: true }] : [false, {}, ["no"]]))
  const domain = trait("domain", "folder", async ({ path, checkTrait }) => {
    await checkTrait("__ignored__", "src/cart/index.ts")
    return path.path === "src/cart" ? holds() : [false, {}, ["no"]]
  })
  const memory = await pass(t, [ignored, domain], { root: true, autoIgnoreDirectFolderAtomFiles: true }).run
  assert.deepEqual(memory.get("src/cart/index.ts")?.get("__ignored__"), [true, { mine: true }])
})

test("a finished pass writes traits.json once, at the end", async (t) => {
  const { root, run } = pass(t, [trait("pure", "file", holds)])
  await run
  const json = JSON.parse(readFileSync(path.join(root, ".bloup/.cache/traits.json"), "utf8")) as Record<string, unknown>
  assert.deepEqual(json["src/utils/format.ts"], { pure: [true, {}] })
})

test("a throw from a check leaves the previous traits.json in place", async (t) => {
  const { root, run } = pass(t, [trait("pure", "file", () => { throw new Error("boom") })], { root: true }, { ".bloup/.cache/traits.json": "previous" })
  await assert.rejects(run, /^Error: boom$/)
  assert.equal(readFileSync(path.join(root, ".bloup/.cache/traits.json"), "utf8"), "previous")
})

test("a cycle caught by a check still fails the pass and writes nothing", async (t) => {
  const swallowing = trait("pure", "file", async ({ path, checkTrait }) => {
    try {
      await checkTrait("pure", path.path)
    } catch {
      // swallowed on purpose
    }
    return holds()
  })
  const { root, run } = pass(t, [swallowing])
  await assert.rejects(run, /cycle: pure/)
  assert.equal(existsSync(path.join(root, ".bloup/.cache/traits.json")), false)
})
