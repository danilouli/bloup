export type FullstackFamilyRulesOptions = {
  scope?: string
  maxParams?: number | false
  forbiddenModules?: readonly string[]
  envAllowlist?: readonly string[]
  reservedLiterals?: readonly string[]
  boundary?: boolean
}

export declare function barrelPatternsFor(scope: string): Array<{ group: string[]; message: string }>
export declare function envBoundarySelectors(envAllowlist: readonly string[]): Array<{ selector: string; message: string }>
export declare function reservedLiteralSelectors(reservedLiterals: readonly string[]): Array<{ selector: string; message: string }>
export declare function globalThisGuardSelectors(): Array<{ selector: string; message: string }>
export declare function dynamicForbiddenImportSelectors(modules: readonly string[]): Array<{ selector: string; message: string }>
export declare function fullstackImportRule(options?: { scope?: string; forbiddenModules?: readonly string[] }): unknown[]
export declare function fullstackFamilyRules(options?: FullstackFamilyRulesOptions): Record<string, unknown>
