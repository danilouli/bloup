import type { TestRunKind } from "../classifyTestRun/index.ts"

export type TestFirstEntry = {
  kind: TestRunKind
  detail: string
  hash: string
}

export type TestFirstEvidence = {
  version: 1
  files: Record<string, TestFirstEntry>
}
