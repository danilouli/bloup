import assert from "node:assert/strict"
import { test } from "node:test"
import type { LoadedScope, Path, ScopeCheck } from "../contracts.ts"
import { createTraitMemory } from "../traits/traitMemory.ts"
import { runScopePass } from "./scopePass.ts"

const scanned: Path[] = [
  { path: "bloup.scope.ts", type: "file" },
  { path: "src", type: "folder" },
  { path: "src/bloup.scope.ts", type: "file" },
  { path: "src/cart", type: "folder" },
  { path: "src/cart/apply.ts", type: "file" },
  { path: "src/ui", type: "folder" },
  { path: "src/ui/bloup.scope.ts", type: "file" },
  { path: "src/ui/Button.vue", type: "file" },
]

function memory() {
  const traits = createTraitMemory()
  traits.set("src/cart", new Map([["domain", [true, {}]]]))
  traits.set("src/cart/apply.ts", new Map([["__ignored__", [true, { parentAtomFolder: "src/cart" }]], ["pure", [true, {}]]]))
  traits.set("src/ui/Button.vue", new Map([["vue", [true, {}]]]))
  return traits
}

async function run(scopes: LoadedScope[]) {
  const lines: string[] = []
  const failed = await runScopePass({ root: "/project", scopes, scanned, memory: memory(), log: (line) => lines.push(line) })
  return { failed, lines }
}

test("every scope prints success in scopePath order, the root as (root)", async () => {
  const { failed, lines } = await run([
    { scopePath: "", scope: { root: true } },
    { scopePath: "src", scope: { traits: ["domain", "pure"] } },
    { scopePath: "src/ui", scope: { traits: ["vue"] } },
  ])
  assert.equal(failed, false)
  assert.deepEqual(lines, ["scope (root): success", "scope src: success", "scope src/ui: success"])
})

test("a failing scope prints its lines, the next scope still runs, and failures repeat at the end", async () => {
  const check: ScopeCheck = ({ paths, getTraits }) => {
    const domains = paths.filter((entry) => getTraits(entry.path).get("domain")?.[0] === true)
    return domains.length === 0 ? [true] : [false, domains.map((entry) => `domain is not allowed in ${entry.path}`)]
  }
  const { failed, lines } = await run([
    { scopePath: "", scope: { root: true } },
    { scopePath: "src", scope: { traits: ["pure"], check } },
    { scopePath: "src/ui", scope: { traits: ["vue"] } },
  ])
  assert.equal(failed, true)
  assert.deepEqual(lines, [
    "scope (root): success",
    "scope src: failure",
    'trait "domain" is outside this scope at src/cart',
    "domain is not allowed in src/cart",
    "scope src/ui: success",
    "",
    "-------",
    "SCOPES VALIDATION FAILED",
    "scope src: failure",
    'trait "domain" is outside this scope at src/cart',
    "domain is not allowed in src/cart",
  ])
})

test("a check receives only the paths its scope owns, without files dropped by a parent atom", async () => {
  let seen: string[] = []
  await run([
    { scopePath: "", scope: { root: true } },
    { scopePath: "src", scope: { check: ({ scopePath, paths }) => ((seen = [scopePath, ...paths.map((entry) => entry.path)]), [true]) } },
    { scopePath: "src/ui", scope: {} },
  ])
  assert.deepEqual(seen, ["src", "src", "src/bloup.scope.ts", "src/cart"])
})

test("getTraits gives the stored traits, empty for an unknown path, and cannot change the memory", async () => {
  const traits = memory()
  let seen: unknown
  await runScopePass({
    root: "/project",
    scanned,
    memory: traits,
    log: () => {},
    scopes: [{
      scopePath: "",
      scope: {
        root: true,
        check: ({ getTraits }) => {
          const vue = getTraits("src/ui/Button.vue")
          ;(vue as Map<string, unknown>).delete("vue")
          seen = { unknown: getTraits("nope.ts").size, vue: getTraits("src/ui/Button.vue").get("vue") }
          return [true]
        },
      },
    }],
  })
  assert.deepEqual(seen, { unknown: 0, vue: [true, {}] })
})

test("a throw from a scope check stops the remaining scopes", async () => {
  const lines: string[] = []
  const pass = runScopePass({
    root: "/project",
    scanned,
    memory: memory(),
    log: (line) => lines.push(line),
    scopes: [
      { scopePath: "", scope: { root: true, check: () => { throw new Error("boom") } } },
      { scopePath: "src", scope: { check: () => (lines.push("src ran"), [true]) } },
    ],
  })
  await assert.rejects(pass, /^Error: boom$/)
  assert.deepEqual(lines, [])
})
