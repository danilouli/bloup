import { buildImportGraph } from "../buildImportGraph/index.ts"
import { runtimeReach } from "../runtimeReach/index.ts"
import { typeOnlyChange } from "../typeOnlyChange/index.ts"

export const reachableGateEnabled = true

const lockedPackageDirs = [
  "packages/drivers",
  "packages/connectors",
  "packages/capabilities",
  "packages/guards",
] as const

export type ReachableChange = {
  path: string
  before: string
  after: string
}

export type ChangeContents = {
  before: (path: string) => string
  after: (path: string) => string
}

function isExtensionsAtom(file: string): boolean {
  return file.startsWith("packages/core/extensions/")
}

function isExtensionChange(change: { path: string; status: string }): boolean {
  return isExtensionsAtom(change.path) && change.status !== "D"
}

export function reachableChangesFor(
  changes: readonly { path: string; status: string }[],
  contents: ChangeContents,
): ReachableChange[] {
  return changes.filter(isExtensionChange).map((change) => ({
    path: change.path,
    before: contents.before(change.path),
    after: contents.after(change.path),
  }))
}

function needsAccept(change: ReachableChange, reached: Set<string>): boolean {
  if (!isExtensionsAtom(change.path)) return false
  if (!reached.has(change.path)) return false
  return !typeOnlyChange(change.before, change.after)
}

export function reachableProblems(root: string, changes: readonly ReachableChange[]): string[] {
  const reached = runtimeReach(buildImportGraph(root), [...lockedPackageDirs])
  return changes
    .filter((change) => needsAccept(change, reached))
    .map((change) => `${change.path}: reachable extension change needs accept`)
}
