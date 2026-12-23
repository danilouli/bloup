import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import { callBond, renderBond } from "../bonds/bondId.ts"
import type { Bond } from "../bonds/typing.ts"
import { readMutationProof, writeMutationProof, type MutationAtomProof } from "../mutation/proof.ts"
import { sampleMutants } from "../mutation/sample.ts"
import { hashText } from "../mutation/typescriptMutator.ts"
import { wiringMutants } from "../mutation/wiringMutants.ts"
import type { TestCommand } from "../typing.ts"
import { runIntegrationWiring } from "./runIntegrationWiring.ts"

const domain = "src/domains/demo"
const file = `${domain}/used/main.ts`
const source = "export const other = (value: number): number => value\nexport const used = (): number => other(1)\n"
const indexSource = "export const demo = 1\n"
const callText = "other(1)"

const nodeTest: TestCommand = {
  command: process.execPath,
  args: ["--experimental-strip-types", "--test"],
  testFile: "int.test.ts",
}

function callingTest(): string {
  return [
    "import assert from \"node:assert/strict\"",
    "import { test } from \"node:test\"",
    "import { used } from \"./used/main.ts\"",
    "test(\"calls\", () => { assert.equal(used(), 1) })",
    "",
  ].join("\n")
}

function idleTest(): string {
  return "import { test } from \"node:test\"\ntest(\"does not call\", () => {})\n"
}

function usedBond(): Bond {
  const start = source.indexOf(callText)
  return callBond({ from: `${domain}/used`, to: `${domain}/other`, at: { file, start, end: start + callText.length } })
}

function project(t: TestContext, testSource: string, extra: Record<string, string> = {}): string {
  return writeProject(t, {
    [`${domain}/index.ts`]: indexSource,
    [`${domain}/int.test.ts`]: testSource,
    [file]: source,
    ...extra,
  })
}

function run(root: string, bonds: readonly Bond[], overrides: Partial<Parameters<typeof runIntegrationWiring>[0]> = {}) {
  return runIntegrationWiring({
    root,
    ticketDir: path.join(root, "ticket"),
    domain,
    test: nodeTest,
    bonds,
    sampleSize: 5,
    minScore: 80,
    timeoutMs: 30_000,
    ...overrides,
  })
}

function stored(root: string): MutationAtomProof {
  const proof = readMutationProof(path.join(root, "ticket")).atoms[domain]
  assert.ok(proof)
  return proof
}

test("a calling test kills the drop and the proof records the domain and int.test.ts hashes", (t) => {
  const root = project(t, callingTest())
  const bond = usedBond()
  writeMutationProof(path.join(root, "ticket"), {
    version: 1,
    atoms: {
      other: {
        originalMainHash: "kept", originalTestHash: "kept", finalMainHash: "kept", finalTestHash: "kept",
        integrationTest: null, originalIntegrationTestHash: null, finalIntegrationTestHash: null,
        restored: true, originalPass: true, exhausted: true, events: [],
      },
    },
  })
  const result = run(root, [bond])
  const proof = stored(root)
  const sampled = sampleMutants(wiringMutants({
    domain,
    bonds: [bond],
    sources: new Map([[file, source]]),
  }), hashText(indexSource), 5)
  assert.equal(result.ok, true)
  assert.deepEqual(result.problems, [])
  assert.deepEqual(proof, {
    originalMainHash: hashText(indexSource),
    originalTestHash: hashText(callingTest()),
    finalMainHash: hashText(indexSource),
    finalTestHash: hashText(callingTest()),
    integrationTest: `${domain}/int.test.ts`,
    originalIntegrationTestHash: hashText(callingTest()),
    finalIntegrationTestHash: hashText(callingTest()),
    restored: true,
    originalPass: true,
    exhausted: true,
    sampled: true,
    events: sampled.map((mutant, index) => ({
      index,
      outcome: "killed",
      mutantHash: mutant.sourceHash,
      originalPass: true,
    })),
  })
  assert.ok(proof.events.some((event) => event.mutantHash === sampled.find((mutant) => mutant.replacement === "void 0")?.sourceHash))
  assert.equal(readFileSync(path.join(root, file), "utf8"), source)
  assert.equal(readMutationProof(path.join(root, "ticket")).atoms.other?.originalMainHash, "kept")
  assert.equal(existsSync(path.join(root, "ticket", "mutation-proof.json.tmp")), false)
})

test("a test that does not call the bond lets the mutant survive", (t) => {
  const root = project(t, idleTest())
  const result = run(root, [usedBond()])
  const proof = stored(root)
  assert.equal(result.ok, false)
  assert.deepEqual(result.problems, [`${domain}: integration mutation score 0, limit 80 (killed 0/${proof.events.length})`])
  assert.ok(proof.events.every((event) => event.outcome === "survived" && event.originalPass === true))
  assert.equal(readFileSync(path.join(root, file), "utf8"), source)
})

test("a compile failure is discarded and does not run the test", (t) => {
  const root = project(t, idleTest())
  let calls = 0
  const result = run(root, [usedBond()], {
    compile: () => false,
    runTest: () => {
      calls += 1
      return true
    },
  })
  const proof = stored(root)
  assert.equal(calls, 1)
  assert.equal(result.ok, true)
  assert.deepEqual(result.problems, [])
  assert.ok(proof.events.length > 0)
  assert.ok(proof.events.every((event) => event.outcome === "discarded" && event.originalPass === undefined))
  assert.equal(readFileSync(path.join(root, file), "utf8"), source)
})

test("the mutated file is restored when a mutant throws", (t) => {
  const root = project(t, idleTest())
  assert.throws(() => run(root, [usedBond()], {
    compile: () => true,
    runTest: () => {
      if (readFileSync(path.join(root, file), "utf8") !== source) throw new Error("mutant exploded")
      return true
    },
  }), /mutant exploded/)
  assert.equal(readFileSync(path.join(root, file), "utf8"), source)
  assert.equal(existsSync(path.join(root, "ticket", "mutation-proof.json")), false)
})

test("a failing original integration test writes no proof", (t) => {
  const root = project(t, idleTest())
  const result = run(root, [usedBond()], { runTest: () => false })
  assert.equal(result.ok, false)
  assert.deepEqual(result.problems, [`${domain}: integration test failed`])
  assert.equal(existsSync(path.join(root, "ticket", "mutation-proof.json")), false)
  assert.equal(readFileSync(path.join(root, file), "utf8"), source)
})

test("no bonds returns without a proof", (t) => {
  const root = project(t, idleTest())
  let called = false
  const result = run(root, [], {
    runTest: () => {
      called = true
      return false
    },
  })
  assert.equal(called, false)
  assert.deepEqual(result, { ok: true, problems: [] })
  assert.equal(existsSync(path.join(root, "ticket", "mutation-proof.json")), false)
})

test("five wiring mutants are sampled from the domain index hash", (t) => {
  const many = "export const run = (): number => a(1) + b(2) + c(3) + d(4)\n"
  const manyFile = `${domain}/many/main.ts`
  const bonds = ["a(1)", "b(2)", "c(3)", "d(4)"].map((call) => {
    const start = many.indexOf(call)
    return callBond({ from: domain, to: `${domain}/target`, at: { file: manyFile, start, end: start + call.length } })
  })
  const root = project(t, idleTest(), { [manyFile]: many })
  const result = run(root, bonds, { minScore: 0, runTest: () => true })
  const mutants = wiringMutants({ domain, bonds, sources: new Map([[manyFile, many]]) })
  const sampled = sampleMutants(mutants, hashText(indexSource), 5)
  assert.equal(result.ok, true)
  assert.equal(mutants.length, 8)
  assert.deepEqual(stored(root).events.map((event) => event.mutantHash), sampled.map((mutant) => mutant.sourceHash))
  assert.equal(readFileSync(path.join(root, manyFile), "utf8"), many)
})

test("a custom template compiler hook compiles non-TS wiring mutants and restores the file", (t) => {
  const vueFile = `${domain}/view/main.vue`
  const vue = "<template><p>Hi</p></template>\n"
  const element = "<p>Hi</p>"
  const start = vue.indexOf(element)
  const bond = renderBond({ from: domain, to: domain, at: { file: vueFile, start, end: start + element.length } })
  const root = project(t, idleTest(), { [vueFile]: vue })
  const result = run(root, [bond], {
    compile: (source) => source.includes("<template>"),
    runTest: () => !readFileSync(path.join(root, vueFile), "utf8").includes("<!-- -->"),
  })
  assert.equal(result.ok, true)
  assert.equal(stored(root).events[0]?.outcome, "killed")
  assert.equal(readFileSync(path.join(root, vueFile), "utf8"), vue)
})
