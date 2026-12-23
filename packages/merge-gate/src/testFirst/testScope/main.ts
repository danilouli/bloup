import path from "node:path"
import type { FileChange } from "../../changes/index.ts"
import { matchesPattern } from "../../workflowConfig/index.ts"

export const lockedTestPatterns: readonly string[] = ["**/*.test.ts"]

export function testScopeProblems(
  changes: readonly FileChange[],
  scope: readonly string[],
  ticketDir: string,
  scopeLabel = "files listed in expect-tests.yml",
): string[] {
  const allowed = new Set(scope.map((file) => path.normalize(file)))
  const ticket = path.normalize(ticketDir)
  return changes
    .filter((change) => !allowed.has(path.normalize(change.path)) && path.dirname(path.normalize(change.path)) !== ticket)
    .map((change) => `${change.path}: testImpl may only change ${scopeLabel}`)
}

function removedDirs(changes: readonly FileChange[], entryName: string): Set<string> {
  return new Set(
    changes
      .filter((change) => change.status === "D" && path.basename(change.path) === entryName)
      .map((change) => path.dirname(path.normalize(change.path))),
  )
}

function underRemovedPackage(file: string, roots: Set<string>): boolean {
  const normalized = path.normalize(file)
  for (const root of roots) {
    if (normalized === root || normalized.startsWith(`${root}${path.sep}`)) return true
  }
  return false
}

function domainTestFile(file: string): boolean {
  if (path.basename(file) === "int.test.ts") return true
  return file.split(path.sep).includes("int.test")
}

export function testLockProblems(changes: readonly FileChange[], lockedFiles: readonly string[]): string[] {
  const locked = new Set(lockedFiles.map((file) => path.normalize(file)))
  const removedPackages = removedDirs(changes, "package.json")
  const removedAtoms = removedDirs(changes, "main.ts")
  return changes
    .filter((change) => change.status === "D")
    .filter((change) => {
      const file = path.normalize(change.path)
      if (locked.has(file)) return true
      if (!matchesPattern(change.path, lockedTestPatterns)) return false
      if (domainTestFile(file)) return false
      if (underRemovedPackage(file, removedPackages)) return false
      return !removedAtoms.has(path.dirname(file))
    })
    .map((change) => `${change.path}: tests from testImpl cannot be deleted during implementation`)
}
