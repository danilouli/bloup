import type { FileChange } from "../../changes/index.ts"
import type { WorkflowConfig } from "../../workflowConfig/index.ts"

export type GuardStage = "testImpl" | "impl" | "directImpl" | "ci"

export type GuardContext = {
  stage: GuardStage
  ticketDir: string | null
  base: string
  changes: FileChange[]
  config: WorkflowConfig
  root: string
}

export type GuardCheck = {
  name: string
  stages: GuardStage[]
  advisory?: boolean
  run: (context: GuardContext) => string[] | Promise<string[]>
}

export type GuardCheckResult = {
  name: string
  problems: string[]
  advisory: boolean
  failed: boolean
}

export type GuardChecksOutcome = {
  ok: boolean
  results: GuardCheckResult[]
  failed: number
  problems: string[]
}
