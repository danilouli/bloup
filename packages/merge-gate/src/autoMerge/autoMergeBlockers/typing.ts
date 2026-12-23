import type { FileChange } from "../../changes/index.ts"
import type { WorkflowConfig } from "../../workflowConfig/index.ts"

export type MergeChanges = {
  changes: readonly FileChange[]
}

export type MergePolicy = Pick<WorkflowConfig, "protectedPaths" | "protectedChanges">

export type BlockerReason = "blow-up" | "protected-path" | "protected-change"

export type Blocker = {
  path: string
  reason: BlockerReason
}
