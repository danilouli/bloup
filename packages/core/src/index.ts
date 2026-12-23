export type {
  AnyTrait,
  CheckTrait,
  ContentEntry,
  ContentFor,
  FilePath,
  FolderPath,
  GetTraits,
  IgnoreSource,
  IsIgnored,
  Json,
  LoadedScope,
  MaybePromise,
  Path,
  PathFor,
  Scope,
  ScopeCheck,
  ScopeFile,
  SourceFile,
  Target,
  Trait,
  TraitMatch,
  TraitName,
} from "./contracts.ts"
export { loadScopes } from "./load/loadScopes.ts"
export { loadTraits } from "./load/loadTraits.ts"
export { matchIgnored } from "./load/matchIgnored.ts"
export { ownerScope } from "./load/ownerScope.ts"
export { scanTree } from "./load/scanTree.ts"
export { createCheckTrait, ignoredTrait, type CheckTraitRun } from "./traits/checkTrait.ts"
export { traitContent } from "./traits/traitContent.ts"
export { createTraitMemory, readTraitMemory, writeTraitMemory, type TraitsMapMemory } from "./traits/traitMemory.ts"
export { runTraitPass } from "./traits/traitPass.ts"
export { allowListProblems } from "./scopes/allowList.ts"
export { runScopePass } from "./scopes/scopePass.ts"
export { runCheck } from "./command/runCheck.ts"
