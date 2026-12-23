import { spawnSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import type { TestCommand } from "../typing.ts"
import { mutationScore, readMutationProof, writeMutationProof } from "./proof.ts"
import type { MutationAtomProof, MutationProof, MutationProofEvent } from "./proof.ts"
import { sampleMutants } from "./sample.ts"
import { hashText } from "./typescriptMutator.ts"
import type { Mutant } from "./typing.ts"

export type MutationRequest = {
  root: string
  ticketDir: string
  atom: string
  entry: string
  test: TestCommand
  mutants: readonly Mutant[]
  atomSourceHash: string
  sampleSize: number
  minScore: number
  timeoutMs: number
  runTest?: (command: TestCommand, atom: string, root: string) => boolean
  compile?: (source: string) => boolean
}

export type MutationResult = {
  ok: boolean
  problems: string[]
  proof: MutationProof
}

type Run = (command: TestCommand, atom: string, root: string) => boolean

type Files = {
  entry: string
  test: string
  originalEntry: string
  originalTest: string
}

export function runMutation(request: MutationRequest): MutationResult {
  const files = readFiles(request)
  const run = request.runTest ?? ((command, atom, root) => runTestFile(command, `${atom}/${command.testFile}`, root, request.timeoutMs))
  const key = atomKey(request.root, request.atom)
  if (!run(request.test, request.atom, request.root)) {
    return { ok: false, problems: [`${key}: original test failed`], proof: { version: 1, atoms: {} } }
  }
  const events = judgeSample(request, files, run)
  const atom = finished(files, events)
  const proof = record(request.ticketDir, key, atom)
  const problem = belowMinScore(`${key}: mutation`, atom, request.minScore)
  return { ok: problem === null, problems: problem === null ? [] : [problem], proof }
}

function readFiles(request: MutationRequest): Files {
  const entry = path.resolve(request.root, request.entry)
  const test = path.resolve(request.root, request.atom, request.test.testFile)
  return { entry, test, originalEntry: readFileSync(entry, "utf8"), originalTest: readFileSync(test, "utf8") }
}

function judgeSample(request: MutationRequest, files: Files, run: Run): MutationProofEvent[] {
  const compile = request.compile ?? syntaxCompiles
  try {
    return sampleMutants(request.mutants, request.atomSourceHash, request.sampleSize).map((mutant, index) =>
      judge(files, mutant, index, compile, () => run(request.test, request.atom, request.root)),
    )
  } finally {
    restore(files)
  }
}

function judge(
  files: Files,
  mutant: Mutant,
  index: number,
  compile: (source: string) => boolean,
  run: () => boolean,
): MutationProofEvent {
  const mutated = files.originalEntry.slice(0, mutant.start) + mutant.replacement + files.originalEntry.slice(mutant.end)
  writeFileSync(files.entry, mutated)
  try {
    const outcome = compile(mutated) ? (run() ? "survived" : "killed") : "discarded"
    return proofEvent(index, outcome, mutant.sourceHash)
  } finally {
    restore(files)
  }
}

function finished(files: Files, events: MutationProofEvent[]): MutationAtomProof {
  return {
    originalMainHash: hashText(files.originalEntry),
    originalTestHash: hashText(files.originalTest),
    finalMainHash: hashText(readFileSync(files.entry, "utf8")),
    finalTestHash: hashText(readFileSync(files.test, "utf8")),
    integrationTest: null,
    originalIntegrationTestHash: null,
    finalIntegrationTestHash: null,
    restored: true,
    originalPass: true,
    exhausted: true,
    sampled: true,
    events,
  }
}

export function proofEvent(index: number, outcome: MutationProofEvent["outcome"], mutantHash: string): MutationProofEvent {
  if (outcome === "discarded") return { index, outcome, mutantHash }
  return { index, outcome, mutantHash, originalPass: true }
}

export function record(ticketDir: string, key: string, atom: MutationAtomProof): MutationProof {
  const proof = readMutationProof(ticketDir)
  proof.atoms[key] = atom
  writeMutationProof(ticketDir, proof)
  return proof
}

// label names the atom and the run, e.g. "src/domains/a: mutation".
export function belowMinScore(label: string, proof: MutationAtomProof, minScore: number): string | null {
  const score = mutationScore(proof)
  if (score === null || score >= minScore) return null
  const killed = proof.events.filter((event) => event.outcome === "killed").length
  const judged = killed + proof.events.filter((event) => event.outcome === "survived").length
  return `${label} score ${score}, limit ${minScore} (killed ${killed}/${judged})`
}

function restore(files: Files): void {
  writeFileSync(files.entry, files.originalEntry)
  writeFileSync(files.test, files.originalTest)
}

export function runTestFile(command: TestCommand, file: string, root: string, timeoutMs: number): boolean {
  // A process already inside node --test sets NODE_TEST_CONTEXT. A nested
  // node --test then skips the file and exits 0, so the mutant looks alive.
  const env = { ...process.env }
  for (const name of Object.keys(env)) {
    if (name.startsWith("NODE_TEST_")) delete env[name]
  }
  const result = spawnSync(command.command, [...command.args, file], {
    cwd: root,
    env,
    timeout: timeoutMs,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.error !== undefined || result.status === null) {
    throw new Error(`${command.command} did not run: ${result.error?.message ?? result.signal ?? "no exit status"}`)
  }
  return result.status === 0
}

export function syntaxCompiles(source: string): boolean {
  const transpiled = ts.transpileModule(source, {
    fileName: "main.ts",
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
  })
  return !(transpiled.diagnostics ?? []).some((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
}

export function atomKey(root: string, atom: string): string {
  return path.relative(path.resolve(root), path.resolve(root, atom)).split(path.sep).join("/")
}
