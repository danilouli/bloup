export { defineTsTrait } from "./defineTsTrait.ts"
export { defaultConfig, readTsRecommendedConfig, type TsRecommendedConfig } from "./config.ts"
export { expandWorkspace, readOptional, underFolder, workspaceDirs } from "./files.ts"
export type { MutatorName, TestCommand, TsTrait } from "./typing.ts"
export { runRecipeCli, type RecipeCliHooks } from "./cli.ts"

export { bondId, callBond, listenBond, portCallBond, renderBond, storeAccessBond } from "./bonds/bondId.ts"
export { callBonds, callBondsInText, scannedSource, uniqueSorted } from "./bonds/callBonds.ts"
export { defaultPortFolders, portBonds, portBondsInProgram } from "./bonds/portBonds.ts"
export { atomOfFile, defaultAtomEntries, resolveImport } from "./bonds/resolveImport.ts"
export type {
  Bond,
  BondEndpoint,
  BondKind,
  CallBondInput,
  ListenBondInput,
  PortCallBondInput,
  RenderBondInput,
  SourceSpan,
  StoreAccessBondInput,
} from "./bonds/typing.ts"

export { fileTrait, folderTrait, logicTrait } from "./traits/defineShape.ts"
export { default as shapeTraits } from "./traits/index.ts"
export { default as functionTrait, createFunctionTrait, type ExtraBondsCollector } from "./traits/function.ts"
export { default as typesTrait } from "./traits/types.ts"
export { default as constantsTrait } from "./traits/constants.ts"
export { default as domainTrait, createDomainTrait, type DomainData, type DomainTraitOptions } from "./traits/domain.ts"
export type { AtomExecutionKind, ShapeData } from "./traits/typing.ts"

export { bondVisibility } from "./scope/bondVisibility.ts"
export { composeScopeChecks } from "./scope/compose.ts"
export { declaredSourceEntries } from "./scope/declaredSourceEntries.ts"
export { strictSourceFiles } from "./scope/strictSourceFiles.ts"

export { cachedProgram, cachedVirtualProgram, relativePosix, sourceFile, type VirtualProgram, type VirtualScriptLang } from "./typescript/program.ts"
export { projectRelative, resolveSymbol, symbolDeclarationPath, typeDeclarationPath, typeDisplayName } from "./typescript/typeDeclaration.ts"

export { duplicationProblems, type CloneGroup } from "./quality/duplication.ts"
export { healthProblems, type HealthFinding, type ScriptExtract, type ScriptExtractor } from "./quality/health.ts"
export { runQuality } from "./quality/runQuality.ts"
export { selectChangedAtoms, type SelectedAtom } from "./quality/selectAtoms.ts"
export { measureUnitCoverage, unitCoverageProblems, type CoverageMeasure, type CoverageReport, type UnitCoverageRequest } from "./quality/unitCoverage.ts"
export { coverageReportFromV8, fileCoverage } from "./quality/v8Coverage.ts"
export type { QualityLimits } from "./quality/typing.ts"

export { readScenarios } from "./scenarios/readScenarios.ts"
export { scenarioContract, type ScenarioContract } from "./scenarios/expectIds.ts"
export { scenarioProblems, testTitles, type TestTitle } from "./scenarios/matchScenarios.ts"
export type { Scenario, ScenariosFile } from "./scenarios/typing.ts"

export { atomRan } from "./integration/atomRan.ts"
export { runDomainIntegration, runIntegrationCommand, type DomainIntegrationCheck, type DomainIntegrationCheckInput } from "./integration/runDomainIntegration.ts"
export { selectChangedDomains } from "./integration/selectDomains.ts"
export { runIntegrationAtomsAndBonds, type IntegrationAtom } from "./integration/runIntegration.ts"
export { runIntegrationWiring } from "./integration/runIntegrationWiring.ts"
export { rangeCovers, rangesForFile, type RawRange } from "./integration/v8Ranges.ts"

export { enumerateMutants } from "./mutation/enumerate.ts"
export { mutationScore, readMutationProof, writeMutationProof, type MutationAtomProof, type MutationProof, type MutationProofEvent } from "./mutation/proof.ts"
export { runMutation, syntaxCompiles, type MutationRequest, type MutationResult } from "./mutation/runMutation.ts"
export { sampleMutants } from "./mutation/sample.ts"
export { hashText, mutantsFromEdits, typescriptEdits, typescriptMutants } from "./mutation/typescriptMutator.ts"
export { wiringMutants } from "./mutation/wiringMutants.ts"
export type { Mutant, MutatorFn, MutatorInput } from "./mutation/typing.ts"

export {
  createNpmPackageAdapter,
  firstPublishedMsFromNpm,
  npmLockDependencies,
  npmManifestDependencies,
  type FetchLike,
  type GitRunner,
  type NpmDeclaredDependency,
} from "./npmPackageAdapter.ts"
