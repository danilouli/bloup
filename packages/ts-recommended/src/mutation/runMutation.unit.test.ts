import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test, type TestContext } from "node:test"
import { mutationScore, readMutationProof, writeMutationProof, type MutationAtomProof, type MutationProof } from "./proof.ts"
import { runMutation, type MutationRequest } from "./runMutation.ts"
import { sampleMutants } from "./sample.ts"
import type { Mutant } from "./typing.ts"

const source = "export const value = 1\n"
const listed = "unit test\n"
const atom = "pkg/widget"
const entry = `${atom}/main.ts`
const realTest = [
  "import assert from \"node:assert/strict\"",
  "import { test } from \"node:test\"",
  "import { value } from \"./main.ts\"",
  "test(\"value stays 1\", () => { assert.equal(value, 1) })",
  "",
].join("\n")

function hash(text: string): string {
  return createHash("sha256").update(text).digest("hex")
}

function project(t: TestContext, testSource = listed): string {
  const root = mkdtempSync(path.join(tmpdir(), "recipe-mutation-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const [file, text] of [[entry, source], [`${atom}/unit.test.ts`, testSource]] as const) {
    const absolute = path.join(root, file)
    mkdirSync(path.dirname(absolute), { recursive: true })
    writeFileSync(absolute, text)
  }
  return root
}

function edited(id: string, replacement: string): Mutant {
  const start = source.indexOf("1")
  const mutated = `${source.slice(0, start)}${replacement}${source.slice(start + 1)}`
  return { id, atom, file: entry, start, end: start + 1, replacement, sourceHash: hash(mutated) }
}

function request(root: string, overrides: Partial<MutationRequest> = {}): MutationRequest {
  return {
    root,
    ticketDir: path.join(root, "ticket"),
    atom,
    entry,
    test: { command: process.execPath, args: ["--test"], testFile: "unit.test.ts" },
    mutants: [edited("only", "2")],
    atomSourceHash: hash(source),
    sampleSize: 10,
    minScore: 80,
    timeoutMs: 20_000,
    ...overrides,
  }
}

function entryText(root: string): string {
  return readFileSync(path.join(root, entry), "utf8")
}

function stored(proof: MutationProof): MutationAtomProof {
  const found = proof.atoms[atom]
  assert.ok(found)
  return found
}

function sampleFlag(proof: MutationAtomProof): boolean | undefined {
  return (proof as MutationAtomProof & { sampled?: boolean }).sampled
}

function keptProof(): MutationAtomProof {
  return {
    originalMainHash: "kept", originalTestHash: "kept-test", finalMainHash: "kept", finalTestHash: "kept-test",
    integrationTest: null, originalIntegrationTestHash: null, finalIntegrationTestHash: null,
    restored: true, originalPass: true, exhausted: true, events: [],
  }
}

test("a killed sample scores 100, marks the proof sampled, and records originalPass", (t) => {
  const root = project(t)
  const seen: string[] = []
  const result = runMutation(request(root, {
    compile: () => true,
    runTest: () => {
      seen.push(entryText(root))
      return seen.length === 1
    },
  }))
  const proof = stored(result.proof)
  assert.equal(result.ok, true)
  assert.deepEqual(result.problems, [])
  assert.deepEqual(seen, [source, source.replace("1", "2")])
  assert.equal(mutationScore(proof), 100)
  assert.deepEqual(proof, {
    originalMainHash: hash(source), originalTestHash: hash(listed),
    finalMainHash: hash(source), finalTestHash: hash(listed),
    integrationTest: null, originalIntegrationTestHash: null, finalIntegrationTestHash: null,
    restored: true, originalPass: true, exhausted: true, sampled: true,
    events: [{ index: 0, outcome: "killed", mutantHash: hash(source.replace("1", "2")), originalPass: true }],
  })
  assert.equal(entryText(root), source)
  assert.deepEqual(readMutationProof(path.join(root, "ticket")), result.proof)
})

test("a survivor fails the minimum score and stays in the proof", (t) => {
  const root = project(t)
  const result = runMutation(request(root, { compile: () => true, runTest: () => true }))
  const proof = stored(result.proof)
  assert.equal(result.ok, false)
  assert.deepEqual(result.problems, [`${atom}: mutation score 0, limit 80 (killed 0/1)`])
  assert.equal(proof.events[0]?.outcome, "survived")
  assert.equal(mutationScore(proof), 0)
  assert.equal(entryText(root), source)
  assert.deepEqual(readMutationProof(path.join(root, "ticket")), result.proof)
})

test("a compile failure is discarded and does not count against the score", (t) => {
  const root = project(t)
  const calls: string[] = []
  const result = runMutation(request(root, {
    mutants: [edited("a-broken", "BROKEN"), edited("b-live", "2")],
    compile: (text) => !text.includes("BROKEN"),
    runTest: () => {
      calls.push(entryText(root))
      return calls.length === 1
    },
  }))
  const proof = stored(result.proof)
  assert.equal(result.ok, true)
  assert.deepEqual(calls, [source, source.replace("1", "2")])
  assert.deepEqual(proof.events.map((event) => event.outcome), ["discarded", "killed"])
  assert.equal(proof.events[0]?.mutantHash, hash(source.replace("1", "BROKEN")))
  assert.equal(mutationScore(proof), 100)
  assert.equal(entryText(root), source)
})

test("a test command that cannot spawn is not counted as a killed mutant", (t) => {
  const root = project(t)
  const bad = request(root, { test: { command: path.join(root, "missing-command"), args: [], testFile: "unit.test.ts" } })
  assert.throws(() => runMutation(bad), /did not run/)
  assert.equal(entryText(root), source)
})

test("the default compiler discards a syntax-invalid mutant", (t) => {
  const root = project(t)
  let calls = 0
  const result = runMutation(request(root, {
    mutants: [edited("broken", "(")],
    runTest: () => {
      calls += 1
      return true
    },
  }))
  const proof = stored(result.proof)
  assert.equal(calls, 1)
  assert.equal(result.ok, true)
  assert.deepEqual(result.problems, [])
  assert.equal(proof.events[0]?.outcome, "discarded")
  assert.equal(mutationScore(proof), null)
  assert.equal(entryText(root), source)
})

test("the original entry is restored when a mutant throws", (t) => {
  const root = project(t)
  assert.throws(() => runMutation(request(root, {
    compile: () => true,
    runTest: () => {
      if (entryText(root) !== source) throw new Error("mutant exploded")
      return true
    },
  })), /mutant exploded/)
  assert.equal(entryText(root), source)
  assert.equal(readFileSync(path.join(root, atom, "unit.test.ts"), "utf8"), listed)
  assert.equal(existsSync(path.join(root, "ticket", "mutation-proof.json")), false)
})

test("a failing original test writes nothing", (t) => {
  const root = project(t)
  const proofPath = path.join(root, "ticket", "mutation-proof.json")
  writeMutationProof(path.join(root, "ticket"), { version: 1, atoms: { other: keptProof() } })
  const before = readFileSync(proofPath, "utf8")
  const result = runMutation(request(root, {
    runTest: () => false,
    compile: () => { throw new Error("compile should not run") },
  }))
  assert.equal(result.ok, false)
  assert.deepEqual(result.problems, [`${atom}: original test failed`])
  assert.deepEqual(result.proof, { version: 1, atoms: {} })
  assert.equal(readFileSync(proofPath, "utf8"), before)
  assert.equal(entryText(root), source)
})

test("a run keeps atoms already stored in the proof", (t) => {
  const root = project(t)
  writeMutationProof(path.join(root, "ticket"), { version: 1, atoms: { other: keptProof() } })
  const result = runMutation(request(root, { compile: () => true, runTest: () => true }))
  assert.equal(result.ok, false)
  assert.equal(result.proof.atoms.other?.originalMainHash, "kept")
  assert.equal(result.proof.atoms[atom]?.events[0]?.outcome, "survived")
})

test("only the content-seeded sample is judged", (t) => {
  const root = project(t)
  const mutants = [edited("m", "2"), edited("a", "3"), edited("z", "4")]
  const seed = hash(source)
  let calls = 0
  const result = runMutation(request(root, {
    mutants,
    atomSourceHash: seed,
    sampleSize: 1,
    compile: () => true,
    runTest: () => {
      calls += 1
      return calls === 1
    },
  }))
  const picked = sampleMutants(mutants, seed, 1)[0]
  assert.equal(stored(result.proof).events.length, 1)
  assert.equal(stored(result.proof).events[0]?.mutantHash, picked?.sourceHash)
  assert.equal(calls, 2)
})

test("a real node test records the killed mutant in the ticket proof", (t) => {
  const root = project(t, realTest)
  const mutant = edited("only", "2")
  const result = runMutation(request(root, { mutants: [mutant] }))
  const proof = stored(result.proof)
  assert.equal(result.ok, true)
  assert.deepEqual(result.problems, [])
  assert.equal(result.proof.version, 1)
  assert.equal(sampleFlag(proof), true)
  assert.deepEqual(proof.events, [{ index: 0, outcome: "killed", mutantHash: mutant.sourceHash, originalPass: true }])
  assert.equal(proof.finalMainHash, proof.originalMainHash)
  assert.equal(proof.finalTestHash, hash(realTest))
  assert.equal(entryText(root), source)
  assert.equal(existsSync(path.join(root, "ticket", "mutation-proof.json")), true)
})

test("a survived mutant records originalPass true on the sampled proof", (t) => {
  const root = project(t)
  const result = runMutation(request(root, { compile: () => true, runTest: () => true }))
  const proof = stored(result.proof)
  assert.equal(proof.events[0]?.outcome, "survived")
  assert.equal(proof.events[0]?.originalPass, true)
  assert.equal(sampleFlag(proof), true)
})

test("a discarded mutant omits originalPass while the killed mutant records it", (t) => {
  const root = project(t)
  const broken = edited("a-broken", "BROKEN")
  const live = edited("b-live", "2")
  const result = runMutation(request(root, {
    mutants: [broken, live],
    compile: (text) => !text.includes("BROKEN"),
    runTest: () => entryText(root) === source,
  }))
  const proof = stored(result.proof)
  assert.deepEqual(proof.events, [
    { index: 0, outcome: "discarded", mutantHash: broken.sourceHash },
    { index: 1, outcome: "killed", mutantHash: live.sourceHash, originalPass: true },
  ])
  assert.equal(sampleFlag(proof), true)
  assert.equal(proof.originalMainHash, hash(source))
  assert.equal(proof.finalMainHash, hash(source))
  assert.equal(proof.originalTestHash, hash(listed))
  assert.equal(proof.finalTestHash, hash(listed))
})
