import type { Bond } from "../bonds/typing.ts"

export type AtomExecutionKind = "logic" | "data" | "none"

export type ShapeData = {
  entry: string
  files: string[]
  folders: string[]
  missing: string[]
  unexpected: string[]
  executionKind: AtomExecutionKind
  bonds: Bond[]
}
