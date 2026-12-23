import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import type { Bond } from "../bonds/typing.ts"
import { readOptional } from "../files.ts"
import {
  atomKey as domainKey,
  belowMinScore,
  proofEvent,
  record,
  runTestFile,
  syntaxCompiles as typescriptCompiles,
} from "../mutation/runMutation.ts"
import type { MutationAtomProof, MutationProofEvent } from "../mutation/proof.ts"
import { sampleMutants } from "../mutation/sample.ts"
import { hashText } from "../mutation/typescriptMutator.ts"
import type { Mutant } from "../mutation/typing.ts"
import { wiringMutants } from "../mutation/wiringMutants.ts"
import type { TestCommand } from "../typing.ts"

type WiringInput = {
  root: string
  ticketDir: string
  domain: string
  test: TestCommand
  bonds: readonly Bond[]
  sampleSize: number
  minScore: number
  timeoutMs: number
  runTest?: (input: { root: string; command: TestCommand; domain: string }) => boolean
  compile?: (source: string, file?: string) => boolean
}

export function runIntegrationWiring(input: WiringInput): { ok: boolean; problems: string[] } {
  if (input.bonds.length === 0) return { ok: true, problems: [] }
  const key = domainKey(input.root, input.domain)
  const sources = readSources(input.root, input.bonds)
  const originalIndex = readFileSync(indexPath(input), "utf8")
  const originalTest = readFileSync(testPath(input), "utf8")
  if (!run(input)) return { ok: false, problems: [`${key}: integration test failed`] }
  const events = judgeAll(input, key, sources, originalIndex)
  const atom = proofAtom(input, key, originalIndex, originalTest, events)
  record(input.ticketDir, key, atom)
  const problem = belowMinScore(`${key}: integration mutation`, atom, input.minScore)
  return { ok: problem === null, problems: problem === null ? [] : [problem] }
}

function judgeAll(input: WiringInput, key: string, sources: Map<string, string>, indexText: string): MutationProofEvent[] {
  const mutants = wiringMutants({ domain: key, bonds: input.bonds, sources })
  const sampled = sampleMutants(mutants, hashText(indexText), input.sampleSize)
  try {
    return sampled.map((mutant, index) => judge(input, sources, mutant, index))
  } finally {
    restoreAll(input.root, sources)
  }
}

function judge(input: WiringInput, sources: Map<string, string>, mutant: Mutant, index: number): MutationProofEvent {
  const original = sources.get(mutant.file)
  if (original === undefined) return proofEvent(index, "discarded", mutant.sourceHash)
  const mutated = original.slice(0, mutant.start) + mutant.replacement + original.slice(mutant.end)
  const absolute = path.join(input.root, mutant.file)
  writeFileSync(absolute, mutated)
  try {
    const compile = input.compile ?? typescriptCompiles
    const outcome = compile(mutated, mutant.file) ? judged(input) : "discarded"
    return proofEvent(index, outcome, mutant.sourceHash)
  } finally {
    writeFileSync(absolute, original)
  }
}

function judged(input: WiringInput): "killed" | "survived" {
  return run(input) ? "survived" : "killed"
}

function proofAtom(
  input: WiringInput,
  key: string,
  originalIndex: string,
  originalTest: string,
  events: MutationProofEvent[],
): MutationAtomProof {
  const finalTest = hashText(readFileSync(testPath(input), "utf8"))
  return {
    originalMainHash: hashText(originalIndex),
    originalTestHash: hashText(originalTest),
    finalMainHash: hashText(readFileSync(indexPath(input), "utf8")),
    finalTestHash: finalTest,
    integrationTest: `${key}/${input.test.testFile}`,
    originalIntegrationTestHash: hashText(originalTest),
    finalIntegrationTestHash: finalTest,
    restored: true,
    originalPass: true,
    exhausted: true,
    sampled: true,
    events,
  }
}

function run(input: WiringInput): boolean {
  if (input.runTest !== undefined) {
    return input.runTest({ root: input.root, command: input.test, domain: input.domain })
  }
  return runTestFile(input.test, testedFile(input), input.root, input.timeoutMs)
}

function testedFile(input: WiringInput): string {
  return `${domainKey(input.root, input.domain)}/${input.test.testFile}`
}

function readSources(root: string, bonds: readonly Bond[]): Map<string, string> {
  const sources = new Map<string, string>()
  for (const bond of bonds) {
    if (sources.has(bond.at.file)) continue
    const text = readOptional(path.join(root, bond.at.file))
    if (text !== undefined) sources.set(bond.at.file, text)
  }
  return sources
}

function restoreAll(root: string, sources: ReadonlyMap<string, string>): void {
  for (const [file, text] of sources) writeFileSync(path.join(root, file), text)
}

function indexPath(input: WiringInput): string {
  return path.join(input.root, input.domain, "index.ts")
}

function testPath(input: WiringInput): string {
  return path.join(input.root, input.domain, input.test.testFile)
}
