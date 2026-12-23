import assert from "node:assert/strict"
import { test } from "node:test"
import type { GetTraits, Json, Path, TraitMatch } from "@bloupdev/core"
import { strictSourceFiles } from "../index.ts"

const stray = "not an atom, not inside a folder atom, and not a declared entry or framework file"

function node(path: string, type: "file" | "folder"): Path {
  return { path, type }
}

function held(data: Json = {}): TraitMatch {
  return [true, data]
}

function traitsFrom(stored: Record<string, Record<string, TraitMatch>>): GetTraits {
  return (file) => new Map(Object.entries(stored[file] ?? {}))
}

async function check(input: {
  paths: Path[]
  stored?: Record<string, Record<string, TraitMatch>>
  entries?: readonly string[] | ((root: string) => readonly string[])
  frameworkFolders?: readonly string[]
  root?: string
}) {
  const scope = strictSourceFiles({
    entries: input.entries ?? [],
    frameworkFolders: input.frameworkFolders,
  })
  return scope({
    root: input.root ?? "/repo",
    scopePath: "",
    paths: input.paths,
    getTraits: traitsFrom(input.stored ?? {}),
  })
}

test("a declared entry is allowed", async () => {
  const result = await check({
    entries: ["packages/app/src/main.ts"],
    paths: [node("packages/app/src/main.ts", "file")],
  })
  assert.deepEqual(result, [true])
})

test("an entries function is called with the project root", async () => {
  let seen = ""
  const result = await check({
    root: "/work",
    entries: (root) => {
      seen = root
      return ["packages/app/src/main.ts"]
    },
    paths: [node("packages/app/src/main.ts", "file")],
  })
  assert.equal(seen, "/work")
  assert.deepEqual(result, [true])
})

test("a file under a framework folder, or equal to that folder, is allowed", async () => {
  const result = await check({
    frameworkFolders: ["packages/app/src/pages"],
    paths: [
      node("packages/app/src/pages", "file"),
      node("packages/app/src/pages/index.vue", "file"),
    ],
  })
  assert.deepEqual(result, [true])
})

test("a framework prefix that is not the folder is still stray", async () => {
  const file = "packages/app/src/pages-extra/index.vue"
  const result = await check({
    frameworkFolders: ["packages/app/src/pages"],
    paths: [node(file, "file")],
  })
  assert.deepEqual(result, [false, [`${file}: ${stray}`]])
})

test("a file atom is allowed with no folder atom around it", async () => {
  const file = "packages/lib/src/user.type.ts"
  const result = await check({
    paths: [node(file, "file")],
    stored: { [file]: { types: held({ executionKind: "none", bonds: [] }) } },
  })
  assert.deepEqual(result, [true])
})

test("a file inside a folder atom is allowed when the file itself holds nothing", async () => {
  const atom = "packages/app/src/domains/billing/createUser"
  const result = await check({
    paths: [node(`${atom}/internal/helper.ts`, "file"), node(atom, "folder")],
    stored: { [atom]: { function: held({ entry: `${atom}/main.ts`, missing: [], unexpected: [] }) } },
  })
  assert.deepEqual(result, [true])
})

test("a file marked __ignored__ with parentAtomFolder is allowed when that folder is an atom", async () => {
  const atom = "packages/app/src/domains/billing"
  const file = `${atom}/index.ts`
  const result = await check({
    paths: [node(file, "file"), node(atom, "folder")],
    stored: {
      [atom]: { domain: held({ missing: [], unexpected: [] }) },
      [file]: { __ignored__: held({ parentAtomFolder: atom }) },
    },
  })
  assert.deepEqual(result, [true])
})

test("a file that only holds __ignored__ is stray when no ancestor is an atom", async () => {
  const file = "packages/app/src/helpers.ts"
  const result = await check({
    paths: [node(file, "file")],
    stored: { [file]: { __ignored__: held({ parentAtomFolder: "packages/app/src" }) } },
  })
  assert.deepEqual(result, [false, [`${file}: ${stray}`]])
})

test("an ancestor that does not hold is not a folder atom", async () => {
  const file = "packages/app/src/domains/billing/helpers.ts"
  const result = await check({
    paths: [node(file, "file"), node("packages/app/src/domains/billing", "folder")],
    stored: {
      "packages/app/src/domains/billing": {
        domain: [false, { missing: ["index.ts"], unexpected: ["helpers.ts"] }, ["missing index.ts"]],
      },
    },
  })
  assert.deepEqual(result, [false, [`${file}: ${stray}`]])
})

test("a stray source file fails with the strict line", async () => {
  const file = "packages/app/src/helpers.ts"
  const result = await check({ paths: [node(file, "file")] })
  assert.deepEqual(result, [false, [`${file}: ${stray}`]])
})

test("a path that does not contain /src/ is not judged as a source file", async () => {
  const result = await check({
    paths: [node("src/orphan.ts", "file"), node("packages/app/README.md", "file"), node("packages/app/src", "folder")],
  })
  assert.deepEqual(result, [true])
})

test("held missing and unexpected lines are sorted with stray lines", async () => {
  const billing = "packages/a/src/domains/billing"
  const cart = "packages/z/src/domains/cart"
  const loose = "packages/m/src/loose.ts"
  const result = await check({
    paths: [node(cart, "folder"), node(loose, "file"), node(billing, "folder")],
    stored: {
      [billing]: {
        domain: held({ missing: ["int.test.ts", 1], unexpected: ["helpers.ts"] }),
        function: held({ entry: `${billing}/main.ts`, missing: [], unexpected: ["notes.ts"] }),
      },
      [cart]: { function: held({ entry: `${cart}/main.ts`, missing: ["unit.test.ts"], unexpected: [] }) },
    },
  })
  assert.deepEqual(result, [false, [
    `${billing}: missing int.test.ts (domain)`,
    `${billing}: unexpected helpers.ts (domain)`,
    `${billing}: unexpected notes.ts (function)`,
    `${loose}: ${stray}`,
    `${cart}: missing unit.test.ts (function)`,
  ]])
})

test("a trait that does not hold contributes no missing or unexpected line", async () => {
  const folder = "packages/app/src/domains/billing"
  const result = await check({
    paths: [node(folder, "folder")],
    stored: {
      [folder]: { domain: [false, { missing: ["index.ts"], unexpected: ["helpers.ts"] }, ["no"]] },
    },
  })
  assert.deepEqual(result, [true])
})

test("a declared package entry keeps its folder from being judged as a function atom", async () => {
  const folder = "packages/app/src"
  const entry = `${folder}/main.ts`
  const atom = `${folder}/domains/http/createApi`
  const result = await check({
    entries: [entry, `${folder}/index.ts`],
    paths: [
      node(entry, "file"),
      node(`${folder}/index.ts`, "file"),
      node(`${folder}/helpers.ts`, "file"),
      node(folder, "folder"),
      node(`${atom}/main.ts`, "file"),
    ],
    stored: {
      [folder]: { function: held({ entry, missing: ["unit.test.ts"], unexpected: ["domains", "helpers.ts"] }) },
      [atom]: { function: held({ entry: `${atom}/main.ts`, missing: [], unexpected: [] }) },
    },
  })
  assert.deepEqual(result, [false, [`${folder}/helpers.ts: ${stray}`]])
})

test("a real atom still reports missing and unexpected when its entry is not declared", async () => {
  const atom = "packages/app/src/domains/billing/createUser"
  const result = await check({
    entries: ["packages/app/src/main.ts"],
    paths: [node(atom, "folder")],
    stored: {
      [atom]: { function: held({ entry: `${atom}/main.ts`, missing: ["unit.test.ts"], unexpected: ["helpers.ts"] }) },
    },
  })
  assert.deepEqual(result, [false, [
    `${atom}: missing unit.test.ts (function)`,
    `${atom}: unexpected helpers.ts (function)`,
  ]])
})

test("domain int.test support and scenarios.yml are allowed when the folder is not yet an atom", async () => {
  const domain = "packages/app/src/domains/billing"
  const nested = `${domain}/domains/orders`
  const result = await check({
    paths: [
      node(`${domain}/int.test.ts`, "file"),
      node(`${domain}/int.test/unit.test.ts`, "file"),
      node(`${domain}/scenarios.yml`, "file"),
      node(`${nested}/int.test.ts`, "file"),
      node(`${nested}/scenarios.yml`, "file"),
    ],
  })
  assert.deepEqual(result, [true])
})

test("a non-test file under domains, and int.test outside domains, stay stray", async () => {
  const notes = "packages/app/src/domains/billing/notes.ts"
  const direct = "packages/app/src/domains/int.test.ts"
  const outside = "packages/app/src/int.test.ts"
  const result = await check({
    paths: [node(notes, "file"), node(direct, "file"), node(outside, "file")],
  })
  assert.deepEqual(result, [false, [
    `${notes}: ${stray}`,
    `${direct}: ${stray}`,
    `${outside}: ${stray}`,
  ]])
})

test("no owned paths succeeds", async () => {
  assert.deepEqual(await check({ paths: [] }), [true])
})
