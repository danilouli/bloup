export type TestRunKind = "pass" | "behavior" | "planned-code" | "unexpected"

export type TestRunClass = {
  kind: TestRunKind
  detail: string
}

export type TestRunInput = {
  testFile: string
  exitCode: number
  output: string
  plannedFiles: readonly string[]
  /** Without expects: any missing module or export under this root counts as planned code. */
  plannedRoot?: string
  /** Without expects: a missing package with this name prefix (a workspace scope such as `@bloup/`) counts as planned code. */
  plannedScope?: string
}
