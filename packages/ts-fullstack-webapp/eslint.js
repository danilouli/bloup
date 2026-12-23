import { tsRecommendedRules } from "@bloupdev/ts-recommended/eslint"

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function selectorRegExp(text) {
  return escapeRegExp(text).replaceAll("/", "\\/")
}

function alternation(names) {
  return names.map(escapeRegExp).join("|")
}

export function barrelPatternsFor(scope) {
  return [
    { group: [`${scope}/*/*`, `${scope}/*/**`], message: "Import bypasses the package barrel." },
    { group: [`${scope}/*/capability`, `${scope}/*/capability/**`], message: "Import is reserved for capabilities." },
  ]
}

export function envBoundarySelectors(envAllowlist) {
  const denied = `^(?!(?:${alternation(envAllowlist)})$).+`
  const dot = "MemberExpression[object.object.name='process'][object.property.name='env']"
  return [
    {
      selector: `${dot}[computed=false][property.name=/${denied}/]`,
      message: "is not in capabilities.envAllowlist; secrets stay in capabilities.",
    },
    {
      selector: `${dot}[computed=true][property.type='Literal'][property.value=/${denied}/]`,
      message: "is not in capabilities.envAllowlist; secrets stay in capabilities.",
    },
    {
      selector: ":not(MemberExpression) > MemberExpression[object.name='process'][property.name='env']",
      message: "process.env may only be read one allowlisted name at a time.",
    },
    {
      selector: `${dot}[computed=true]:not([property.type='Literal'])`,
      message: "process.env may only be read one allowlisted name at a time.",
    },
  ]
}

export function reservedLiteralSelectors(reservedLiterals) {
  return reservedLiterals.flatMap((text) => {
    const pattern = escapeRegExp(text)
    const message = `"${text}" is reserved for capabilities.`
    return [
      { selector: `Literal[value=/${pattern}/]`, message },
      { selector: `TemplateElement[value.cooked=/${pattern}/]`, message },
    ]
  })
}

export function globalThisGuardSelectors() {
  return ["Reflect.set", "Object.assign", "Object.defineProperty"].map((call) => {
    const [object, property] = call.split(".")
    return {
      selector: `CallExpression[callee.object.name='${object}'][callee.property.name='${property}'][arguments.0.name='globalThis']`,
      message: 'Product code may not modify "globalThis".',
    }
  })
}

export function dynamicForbiddenImportSelectors(modules) {
  return modules.flatMap((name) => {
    const message = `Import "${name}" is not allowed.`
    return [
      { selector: `ImportExpression[source.value='${name}']`, message },
      { selector: `ImportExpression[source.value=/^${selectorRegExp(name)}\\/.+/]`, message },
    ]
  })
}

export function fullstackImportRule(options) {
  const { scope = "@bloup", forbiddenModules = [] } = options ?? {}
  const patterns = [...barrelPatternsFor(scope)]
  if (forbiddenModules.length > 0) {
    patterns.unshift({
      regex: `^(?:${alternation(forbiddenModules)})/.+`,
      message: "Import of a forbidden module is not allowed.",
    })
  }
  return ["error", {
    paths: forbiddenModules.map((name) => ({ name, message: `Import "${name}" is not allowed.` })),
    patterns,
  }]
}

export function fullstackFamilyRules(options) {
  const {
    scope = "@bloup",
    maxParams = 3,
    forbiddenModules = [],
    envAllowlist = ["NODE_ENV", "PORT", "HOST"],
    reservedLiterals = [],
    boundary = true,
  } = options ?? {}
  const base = tsRecommendedRules({ maxParams, forbiddenModules })
  const baseSyntax = base["no-restricted-syntax"].slice(1)
  const extra = boundary
    ? [...envBoundarySelectors(envAllowlist), ...reservedLiteralSelectors(reservedLiterals), ...globalThisGuardSelectors()]
    : []
  return {
    ...base,
    "no-restricted-imports": fullstackImportRule({ scope, forbiddenModules }),
    "no-restricted-syntax": ["error", ...baseSyntax, ...extra, ...dynamicForbiddenImportSelectors(forbiddenModules)],
  }
}
