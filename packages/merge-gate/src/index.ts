export {
  ancestorPaths,
  createCriticalTrait,
  criticalHitInMemory,
  evaluateTraitAutoMerge,
  isCriticalInMemory,
  type CriticalMetadata,
  type CriticalMode,
  type CriticalTraitOptions,
  type GateChange,
  type TraitAutoMergeInput,
  type TraitAutoMergeResult,
  type TraitBlocker,
} from "./criticalTrait.ts"

export {
  checkPackagesWithAdapter,
  collectLockedVersions,
  decidePackage,
  isOldEnough,
  isUnstableVersion,
  lockedOnlyEntry,
  lockedVersionsChanged,
  type CheckPackagesWithAdapterOptions,
  type DecidePackageOptions,
  type DeclaredDependency,
  type PackageDecision,
  type PackagePolicy,
  type PackageRegistryAdapter,
  type PackageUse,
} from "./packagePolicy.ts"

export {
  autoMergeBlockers,
  blowUpMarker,
  type Blocker,
  type BlockerReason,
  type MergeChanges,
  type MergePolicy,
} from "./autoMerge/index.ts"

export {
  classifyMoveOnly,
  enclosingAtom,
  equivalentMoveContent,
  type ClassifyMoveOnlyOptions,
  type MoveOnlyClassification,
  type MoveOnlyContents,
  type MoveOnlyPair,
} from "./changes/classifyMoveOnly/index.ts"

export {
  contentChanged,
  git,
  gitSucceeds,
  parseRawDiff,
  readChanges,
  resolveBase,
  treeBlobs,
  type ChangeStatus,
  type FileChange,
} from "./changes/index.ts"

export {
  matchesPattern,
  parseWorkflowConfig,
  patternRegex,
  readWorkflowConfig,
  workflowConfigProblems,
  type AutoMergeMethod,
  type CapabilityGuard,
  type MutationPolicy,
  type TestConfig,
  type WorkflowConfig,
} from "./workflowConfig/index.ts"

export {
  runGuardChecks,
  type GuardCheck,
  type GuardCheckResult,
  type GuardChecksOutcome,
  type GuardContext,
  type GuardStage,
} from "./guardChecks/index.ts"

export {
  classifyTestRun,
  contractFiles,
  lockedTestPatterns,
  pendingTestFirstFiles,
  readContractFiles,
  readTestFirstEvidence,
  recordTestFirst,
  skippedTestFileProblems,
  skippedTestProblems,
  testFirstEvidenceProblems,
  testFirstFile,
  testFirstProblems,
  testLockProblems,
  testScopeProblems,
  ticketWorkflow,
  type PendingTestFirstInput,
  type TestFirstEntry,
  type TestFirstEvidence,
  type TestRunClass,
  type TestRunInput,
  type TestRunKind,
} from "./testFirst/index.ts"

export {
  capabilityDemandProblems,
  demandSectionProblems,
  demandSections,
  demandsFile,
  type DemandSection,
} from "./proposals/index.ts"

export { nodeVersionProblem, runNodeTest, type NodeTestRequest, type NodeTestRun } from "./testTimeouts/runNodeTest.ts"
