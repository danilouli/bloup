import type { GetTraits, LoadedScope, Path } from "../contracts.ts"
import { ownerScope } from "../load/ownerScope.ts"
import { ignoredTrait } from "../traits/checkTrait.ts"
import type { TraitsMapMemory } from "../traits/traitMemory.ts"
import { allowListProblems } from "./allowList.ts"

type Failure = { label: string; problems: string[] }

function labelOf(scopePath: string): string {
  return scopePath === "" ? "(root)" : scopePath
}

function droppedByParentAtom(memory: TraitsMapMemory, file: string): boolean {
  const match = memory.get(file)?.get(ignoredTrait)
  if (match?.[0] !== true) return false
  const data = match[1]
  return typeof data === "object" && data !== null && !Array.isArray(data) && "parentAtomFolder" in data
}

function ownedPaths(scanned: readonly Path[], scopePaths: readonly string[], scopePath: string, memory: TraitsMapMemory): Path[] {
  return scanned.filter((entry) => ownerScope(scopePaths, entry.path) === scopePath && !droppedByParentAtom(memory, entry.path))
}

function printFailure(log: (line: string) => void, failure: Failure): void {
  log(`scope ${failure.label}: failure`)
  for (const problem of failure.problems) log(problem)
}

export async function runScopePass(options: {
  root: string
  scopes: readonly LoadedScope[]
  scanned: readonly Path[]
  memory: TraitsMapMemory
  log: (line: string) => void
}): Promise<boolean> {
  const { root, scopes, scanned, memory, log } = options
  const scopePaths = scopes.map((entry) => entry.scopePath)
  const getTraits: GetTraits = (file) => new Map(memory.get(file) ?? [])
  const failures: Failure[] = []
  for (const { scopePath, scope } of scopes) {
    const paths = ownedPaths(scanned, scopePaths, scopePath, memory)
    const allowList = allowListProblems({ scope, paths, getTraits })
    const result = scope.check === undefined ? ([true] as const) : await scope.check({ root, scopePath, paths, getTraits })
    const problems = [...allowList, ...(result[0] ? [] : result[1])]
    if (allowList.length === 0 && result[0]) {
      log(`scope ${labelOf(scopePath)}: success`)
      continue
    }
    const failure = { label: labelOf(scopePath), problems }
    failures.push(failure)
    printFailure(log, failure)
  }
  if (failures.length === 0) return false
  log("")
  log("-------")
  log("SCOPES VALIDATION FAILED")
  for (const failure of failures) printFailure(log, failure)
  return true
}
