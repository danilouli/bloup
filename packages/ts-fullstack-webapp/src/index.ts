export { default as schemaTrait } from "./traits/schema.ts"
export { default as fullstackDomainTrait } from "./traits/domain.ts"
export { default as fullstackShapeTraits } from "./traits/index.ts"
export {
  createReachableCriticalTrait,
  defaultLockedPackageDirs,
  defaultReachableOpenDirs,
  type ReachableCriticalOptions,
} from "./traits/reachableCritical.ts"
export { injectionsArePorts } from "./scope/injectionsArePorts.ts"
export {
  domainDuplicatesDriverProblems,
  implementationSatisfiesProblems,
} from "./injectionTypes/index.ts"
export {
  buildImportGraph,
  reachableChangesFor,
  reachableGateEnabled,
  reachableProblems,
  runtimeReach,
  typeOnlyChange,
  unionImportGraphs,
  type ChangeContents,
  type ImportGraph,
  type ReachableChange,
} from "./importGraph/index.ts"
export {
  runTypegen,
  syncEntityTypings,
  type RunTypegen,
  type RunTypegenInput,
  type SyncEntityTypingsInput,
  type SyncEntityTypingsResult,
} from "./typegen/index.ts"
