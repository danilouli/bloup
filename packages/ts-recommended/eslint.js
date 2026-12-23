export function tsRecommendedRules(options) {
  const { maxParams = 3, forbiddenModules = [] } = options ?? {}
  return {
    ...(maxParams === false ? {} : { "max-params": ["error", { max: maxParams }] }),
    "no-eval": "error",
    "no-implied-eval": "error",
    "no-new-func": "error",
    "no-global-assign": "error",
    "no-extend-native": "error",
    "no-restricted-imports": ["error", { paths: forbiddenModules.map((name) => ({ name })) }],
    "no-restricted-syntax": ["error",
      { selector: "ImportExpression > :not(Literal)", message: "Computed import() is not allowed." },
      { selector: "CallExpression[callee.name='require']", message: "require() is not allowed." },
    ],
  }
}

export function tsRecommendedEslintConfig(options) {
  const { files = ["**/*.{ts,vue}"], ...rules } = options ?? {}
  return [{ files, rules: tsRecommendedRules(rules) }]
}
