export {
  cachedScriptProgram,
  mapScriptProgram,
  sfcScript,
  vueCompiles,
  vueScriptExtractor,
  type ScriptProgram,
  type SfcScript,
  type SfcScriptInput,
  type SfcScriptLang,
} from "./sfcScript.ts"
export { storeBonds, storeBondsInText, storeOriginOf } from "./bonds/storeBonds.ts"
export { renderedComponents, vueBonds } from "./bonds/vueBonds.ts"
export { vuePortBondsInText } from "./bonds/vuePortBonds.ts"
export { createVueComponentTrait, createVueFunctionTrait, vueComponentTrait, vueFunctionTrait } from "./traits/vueComponent.ts"
export { vueBondVisibility } from "./scope/vueBondVisibility.ts"
export { vueMutants } from "./mutation/vueMutator.ts"
export { fileBondRecorder, readBondRecords, renderAndListenProblems, type BondRecord } from "./integration/bondRecords.ts"
export { runIntegrationVue } from "./integration/runIntegrationVue.ts"
export { installVueBondRecorder } from "./testing/vueHarness.ts"
