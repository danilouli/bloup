export type TsRecommendedEslintOptions = {
  maxParams?: number | false
  forbiddenModules?: readonly string[]
}

export type TsRecommendedEslintConfigOptions = TsRecommendedEslintOptions & {
  files?: readonly string[]
}

export declare function tsRecommendedRules(options?: TsRecommendedEslintOptions): Record<string, unknown>

export declare function tsRecommendedEslintConfig(options?: TsRecommendedEslintConfigOptions): Array<{
  files: readonly string[]
  rules: Record<string, unknown>
}>
