import type { ScopeCheck } from "@bloupdev/core"
import {
  bondVisibility,
  composeScopeChecks,
  constantsTrait,
  createDomainTrait,
  declaredSourceEntries,
  runRecipeCli,
  strictSourceFiles,
  syntaxCompiles,
  typesTrait,
  type RecipeCliHooks,
} from "@bloupdev/ts-recommended"
import {
  injectionsArePorts,
  schemaTrait,
} from "@bloupdev/ts-fullstack-webapp"
import {
  runIntegrationVue,
  vueBondVisibility,
  vueCompiles,
  vueComponentTrait,
  vueFunctionTrait,
  vueScriptExtractor,
} from "@bloupdev/vue"

export const nuxtDomainTrait = createDomainTrait({
  folderTraits: ["function", "vue-component", "schema", "domain"],
})

export const nuxtShapeTraits = [
  vueFunctionTrait,
  vueComponentTrait,
  schemaTrait,
  typesTrait,
  constantsTrait,
  nuxtDomainTrait,
] as const

export type NuxtScopeOptions = {
  frameworkFolders?: readonly string[]
  allowedComponents?: readonly string[]
  usageFolders?: readonly string[]
  allowedPortFolders?: readonly string[]
}

export function nuxtScopeCheck(options?: NuxtScopeOptions): ScopeCheck {
  return composeScopeChecks([
    strictSourceFiles({
      entries: declaredSourceEntries,
      frameworkFolders: options?.frameworkFolders ?? ["packages/apps/web/app/pages"],
    }),
    injectionsArePorts({
      usageFolders: options?.usageFolders,
      allowedFolders: options?.allowedPortFolders,
    }),
    bondVisibility(),
    vueBondVisibility({
      allowedComponents: options?.allowedComponents ?? ["NuxtLink"],
    }),
  ])
}

export const nuxtRecipeCliHooks: RecipeCliHooks = {
  extractScript: vueScriptExtractor,
  extraIntegrationChecks: [runIntegrationVue],
  compileWiring: (source, file) => (file?.endsWith(".vue") ? vueCompiles(source, file) : syntaxCompiles(source)),
}

export function runNuxtRecipeCli(args: string[]): Promise<number> {
  return runRecipeCli(args, nuxtRecipeCliHooks)
}

export {
  constantsTrait,
  schemaTrait,
  typesTrait,
  vueComponentTrait,
  vueFunctionTrait,
}
