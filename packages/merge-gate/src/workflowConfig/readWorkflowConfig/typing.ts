export type AutoMergeMethod = "squash" | "merge" | "rebase"

export type MutationPolicy = {
  maxMutants: number
  minScore: number
  minKills: number
  maxRepairsPerSurvivor: number
  replayKills: number
  /** When false, a mutant is judged by the atom's unit test only. */
  integration: boolean
  /** When false, mutation testing does not run and a proof is not required. */
  enabled: boolean
}

export type TestConfig = {
  fileTimeoutMs: number
}

export type CapabilityGuard = {
  envAllowlist: string[]
  forbiddenModules: string[]
  reservedLiterals: string[]
}

export type WorkflowConfig = {
  autoMerge: { enabled: boolean; method: AutoMergeMethod }
  lump: { maxAttempts: number; baseBranches: string[]; lockTestsInImpl: boolean }
  mutation: MutationPolicy
  test: TestConfig
  protectedPaths: string[]
  protectedChanges: string[]
  capabilities: CapabilityGuard
}
