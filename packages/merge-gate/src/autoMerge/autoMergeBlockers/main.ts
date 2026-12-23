import path from "node:path"
import type { FileChange } from "../../changes/index.ts"
import { matchesPattern } from "../../workflowConfig/index.ts"
import type { Blocker, BlockerReason, MergeChanges, MergePolicy } from "./typing.ts"

export const blowUpMarker = "blow-up.json"

const backlogItems = /^\.lumpcode\/lumps\/[^/]+\/backlogItems\//
const lumpRootFile = /^\.lumpcode\/lumps\/[^/]+\/([^/]+)$/

function isBlowUp(change: FileChange): boolean {
  return path.posix.basename(change.path) === blowUpMarker && change.status !== "D"
}

function proseAtLumpRoot(file: string): boolean {
  const name = lumpRootFile.exec(file)?.[1]
  return name !== undefined && (name.endsWith(".md") || name.endsWith(".txt"))
}

function lumpcodeOpen(file: string): boolean {
  return backlogItems.test(file) || proseAtLumpRoot(file)
}

function protectedChange(change: FileChange, policy: MergePolicy): boolean {
  return change.status !== "A" && matchesPattern(change.path, policy.protectedChanges)
}

function reasonFor(change: FileChange, policy: MergePolicy): BlockerReason | null {
  if (isBlowUp(change)) return "blow-up"
  if (lumpcodeOpen(change.path)) return null
  if (matchesPattern(change.path, policy.protectedPaths)) return "protected-path"
  return protectedChange(change, policy) ? "protected-change" : null
}

export function autoMergeBlockers(input: MergeChanges, policy: MergePolicy): Blocker[] {
  return input.changes.flatMap((change) => {
    const reason = reasonFor(change, policy)
    return reason === null ? [] : [{ path: change.path, reason }]
  })
}
