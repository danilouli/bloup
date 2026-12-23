import assert from "node:assert/strict"
import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test, type TestContext } from "node:test"
import { mutationScore, readMutationProof, writeMutationProof } from "./proof.ts"
import type { MutationAtomProof, MutationProof, MutationProofEvent } from "./proof.ts"

function directory(t: TestContext): string {
  const root = mkdtempSync(path.join(tmpdir(), "recipe-proof-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

function event(outcome: MutationProofEvent["outcome"], index = 0): MutationProofEvent {
  return { index, outcome, mutantHash: `${outcome}-${index}` }
}

function atom(events: MutationProofEvent[]): MutationAtomProof {
  return {
    originalMainHash: "main",
    originalTestHash: "test",
    finalMainHash: "main",
    finalTestHash: "test",
    integrationTest: null,
    originalIntegrationTestHash: null,
    finalIntegrationTestHash: null,
    restored: true,
    originalPass: true,
    exhausted: true,
    events,
  }
}

test("a proof round-trips through the ticket file", (t) => {
  const root = directory(t)
  const proof: MutationProof = {
    version: 1,
    atoms: {
      "pkg/widget": atom([
        { index: 0, outcome: "killed", mutantHash: "dead", originalPass: true },
        { index: 1, outcome: "discarded", mutantHash: "bad" },
      ]),
    },
  }
  writeMutationProof(root, proof)
  assert.deepEqual(readMutationProof(root), proof)
  assert.equal(existsSync(path.join(root, "mutation-proof.json.tmp")), false)
})

test("the score counts kills and survivors and ignores discarded mutants", () => {
  assert.equal(mutationScore(atom([event("killed"), event("survived", 1), event("discarded", 2)])), 50)
  assert.equal(mutationScore(atom([event("killed"), event("killed", 1), event("survived", 2)])), 66.7)
  assert.equal(mutationScore(atom([event("killed"), event("killed", 1)])), 100)
  assert.equal(mutationScore(atom([event("survived"), event("survived", 1)])), 0)
  assert.equal(mutationScore(atom([event("discarded"), event("discarded", 1)])), null)
  assert.equal(mutationScore(atom([])), null)
})

test("a missing proof file is an empty version 1 proof", (t) => {
  const root = directory(t)
  assert.deepEqual(readMutationProof(root), { version: 1, atoms: {} })
  assert.equal(existsSync(path.join(root, "mutation-proof.json")), false)
})
