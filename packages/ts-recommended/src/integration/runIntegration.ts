import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import type { Bond } from "../bonds/typing.ts"
import type { AtomExecutionKind } from "../traits/typing.ts"
import type { TestCommand } from "../typing.ts"
import { atomRan } from "./atomRan.ts"
import { rangeCovers, rangesForFile, type RawRange } from "./v8Ranges.ts"

export type IntegrationAtom = { path: string; entry: string; executionKind: AtomExecutionKind; bonds: Bond[] }

type RunInput = { root: string; command: TestCommand; domain: string; timeoutMs: number }

type RunResult = {
  ok: boolean
  ranges: (file: string) => RawRange[]
}

type IntegrationInput = {
  test: TestCommand
  atoms: readonly IntegrationAtom[]
  timeoutMs: number
  run?: (input: RunInput) => RunResult
} & {
  root: string
  domain: string
}

export function runIntegrationAtomsAndBonds(input: IntegrationInput): { ok: boolean; problems: string[] } {
  const direct = input.run?.(runRequest(input))
  if (direct !== undefined) return judge(input, direct)
  return coverageJudge(input)
}

function runRequest(input: IntegrationInput): RunInput {
  return { root: input.root, command: input.test, domain: input.domain, timeoutMs: input.timeoutMs }
}

function coverageJudge(input: IntegrationInput): { ok: boolean; problems: string[] } {
  const coverageDir = mkdtempSync(path.join(tmpdir(), "bloup-recipe-int-"))
  try {
    return judge(input, { ok: spawnDomain(input, coverageDir), ranges: cachedRanges(coverageDir, input.root) })
  } finally {
    rmSync(coverageDir, { recursive: true, force: true })
  }
}

function cachedRanges(coverageDir: string, cwd: string): (file: string) => RawRange[] {
  const cache = new Map<string, RawRange[]>()
  return (file) => {
    const hit = cache.get(file)
    if (hit !== undefined) return hit
    const found = rangesForFile(coverageDir, cwd, file)
    cache.set(file, found)
    return found
  }
}

function spawnDomain(input: IntegrationInput, coverageDir: string): boolean {
  const result = spawnSync(process.execPath, [...input.test.args, `${input.domain}/${input.test.testFile}`], {
    cwd: input.root,
    encoding: "utf8",
    env: testEnv(coverageDir),
    timeout: input.timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
  })
  return result.status === 0
}

function testEnv(coverageDir: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_V8_COVERAGE: coverageDir }
  for (const name of Object.keys(env)) {
    if (name.startsWith("NODE_TEST_")) delete env[name]
  }
  return env
}

function judge(input: IntegrationInput, executed: RunResult): { ok: boolean; problems: string[] } {
  if (!executed.ok) return { ok: false, problems: [`${input.domain}: integration test failed`] }
  const problems = input.atoms.flatMap((atom) => atomProblems(input, atom, executed.ranges))
  problems.sort()
  return { ok: problems.length === 0, problems }
}

function atomProblems(input: IntegrationInput, atom: IntegrationAtom, rangesFor: RunResult["ranges"]): string[] {
  const problems: string[] = []
  const entry = coveredEntry(atom)
  if (!atomRan({ root: input.root, entry, executionKind: atom.executionKind, ranges: rangesFor(entry) })) {
    problems.push(`${input.domain}: atom ${atom.path} did not run`)
  }
  for (const bond of atom.bonds) {
    const problem = bondProblem(input.domain, bond, rangesFor)
    if (problem !== undefined) problems.push(problem)
  }
  return problems
}

function coveredEntry(atom: IntegrationAtom): string {
  if (atom.executionKind === "none" && atom.entry.endsWith(".json")) return path.posix.join(atom.path, "index.ts")
  return atom.entry
}

function bondProblem(domain: string, bond: Bond, rangesFor: RunResult["ranges"]): string | undefined {
  if (!checkedBond(bond) || rangeCovers(rangesFor(bond.at.file), bond.at)) return undefined
  return `${domain}: bond ${bond.from} -> ${bond.to} at ${bond.at.file}:${bond.at.start} did not run`
}

function checkedBond(bond: Bond): boolean {
  if (bond.at.file.endsWith(".vue")) return false
  return bond.kind === "call" || bond.kind === "port-call" || bond.kind === "store-access"
}
