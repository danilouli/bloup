import assert from "node:assert/strict"
import { test } from "node:test"
import { ESLint, type Linter } from "eslint"

type RuleOptions = {
  maxParams?: number | false
  forbiddenModules?: readonly string[]
}

type Recipe = {
  tsRecommendedRules: (options?: RuleOptions) => Linter.RulesRecord
  tsRecommendedEslintConfig: (options?: RuleOptions & { files?: string[] }) => Linter.Config[]
}

// eslint.js is plain ESM, so a non-literal import keeps the config loadable without a declaration file.
const specifier: string = "../eslint.js"
const { tsRecommendedRules, tsRecommendedEslintConfig } = (await import(specifier)) as Recipe

// no-global-assign reports a read-only global, and no-implied-eval reports setTimeout only when it is a global.
const languageOptions = {
  ecmaVersion: "latest" as const,
  sourceType: "module" as const,
  globals: { process: "readonly" as const, setTimeout: "readonly" as const },
}

const anywhere = ["**/*.{js,ts,vue}"]

function engine(blocks: readonly Linter.Config[]) {
  return new ESLint({
    overrideConfigFile: true,
    overrideConfig: [{ languageOptions }, ...blocks],
  })
}

async function ruleIds(rules: Linter.RulesRecord, code: string, filePath = "src/fixture.ts") {
  const [result] = await engine([{ files: anywhere, rules }]).lintText(code, { filePath })
  assert.ok(result)
  assert.equal(result.messages.some((message) => message.fatal), false)
  return result.messages.map((message) => message.ruleId)
}

async function wrapperIds(
  options: { files?: string[], maxParams?: number | false, forbiddenModules?: string[] },
  code: string,
  filePath: string,
) {
  const [result] = await engine(tsRecommendedEslintConfig(options)).lintText(code, { filePath, warnIgnored: true })
  assert.ok(result)
  assert.equal(result.messages.some((message) => message.fatal), false)
  return result.messages.filter((message) => message.severity === 2).map((message) => message.ruleId)
}

const restricted = { maxParams: 3, forbiddenModules: ["node:fs"] }

test("tsRecommendedRules returns max-params and the seven always-on rule groups", () => {
  const rules = tsRecommendedRules({ maxParams: 2, forbiddenModules: ["node:fs", "node:vm"] })
  assert.deepEqual(Object.keys(rules).sort(), [
    "max-params",
    "no-eval",
    "no-extend-native",
    "no-global-assign",
    "no-implied-eval",
    "no-new-func",
    "no-restricted-imports",
    "no-restricted-syntax",
  ])
  assert.deepEqual(rules["max-params"], ["error", { max: 2 }])
  assert.equal(rules["no-eval"], "error")
  assert.equal(rules["no-implied-eval"], "error")
  assert.equal(rules["no-new-func"], "error")
  assert.equal(rules["no-global-assign"], "error")
  assert.equal(rules["no-extend-native"], "error")
  assert.deepEqual(rules["no-restricted-imports"], ["error", { paths: [{ name: "node:fs" }, { name: "node:vm" }] }])
})

test("a function over maxParams fails and a function at the ceiling passes", async () => {
  const rules = tsRecommendedRules()
  assert.deepEqual(rules["max-params"], ["error", { max: 3 }])
  assert.deepEqual(await ruleIds(rules, "export function add(a, b, c) { return a + b + c }\n"), [])
  assert.deepEqual(await ruleIds(rules, "export function add(a, b, c, d) { return a + b + c + d }\n"), ["max-params"])
  assert.deepEqual(await ruleIds(tsRecommendedRules({ maxParams: 1 }), "export function add(a, b) { return a + b }\n"), ["max-params"])
})

test("direct eval, implied eval, and new Function fail", async () => {
  const rules = tsRecommendedRules(restricted)
  assert.deepEqual(await ruleIds(rules, "eval(\"1\")\n"), ["no-eval"])
  assert.deepEqual(await ruleIds(rules, "setTimeout(\"return 1\", 0)\n"), ["no-implied-eval"])
  assert.deepEqual(await ruleIds(rules, "const generated = new Function(\"return 1\")\n"), ["no-new-func"])
})

test("require() and a computed import() fail, and a literal import() does not", async () => {
  const rules = tsRecommendedRules(restricted)
  const required = await engine([{ files: anywhere, rules }]).lintText("require(\"x\")\n", { filePath: "src/fixture.ts" })
  assert.deepEqual(required[0]?.messages.map((message) => message.message), ["require() is not allowed."])
  const computed = await engine([{ files: anywhere, rules }]).lintText(
    "export async function load(name) { return import(name) }\n",
    { filePath: "src/fixture.ts" },
  )
  assert.deepEqual(computed[0]?.messages.map((message) => message.message), ["Computed import() is not allowed."])
  assert.deepEqual(await ruleIds(rules, "export async function load() { return import(\"node:path\") }\n"), [])
})

test("assigning a read-only global and extending a builtin prototype fail", async () => {
  const rules = tsRecommendedRules(restricted)
  assert.deepEqual(await ruleIds(rules, "process = {}\n"), ["no-global-assign"])
  assert.deepEqual(await ruleIds(rules, "Array.prototype.x = 1\n"), ["no-extend-native"])
})

test("a module in forbiddenModules fails and a module not listed passes", async () => {
  const rules = tsRecommendedRules({ forbiddenModules: ["node:fs"] })
  assert.deepEqual(await ruleIds(rules, "import \"node:fs\"\n"), ["no-restricted-imports"])
  assert.deepEqual(await ruleIds(rules, "import \"node:path\"\n"), [])
  assert.deepEqual(await ruleIds(tsRecommendedRules(), "import \"node:fs\"\n"), [])
})

test("maxParams false omits max-params and leaves the other rules in place", async () => {
  const rules = tsRecommendedRules({ maxParams: false, forbiddenModules: ["node:fs"] })
  assert.equal(Object.hasOwn(rules, "max-params"), false)
  assert.deepEqual(await ruleIds(rules, "export function add(a, b, c, d) { return a + b + c + d }\n"), [])
  assert.deepEqual(await ruleIds(rules, "eval(\"1\")\n"), ["no-eval"])
})

test("a clean function passes", async () => {
  const code = "import path from \"node:path\"\nexport function add(left, right, extra) {\n  return path.join(String(left), String(right), String(extra))\n}\n"
  assert.deepEqual(await ruleIds(tsRecommendedRules(restricted), code), [])
})

test("the wrapper places the rules under the passed files", async () => {
  const files = ["packages/drivers/**/*.ts"]
  const options = { files, maxParams: 1, forbiddenModules: ["node:fs"] }
  const blocks = tsRecommendedEslintConfig(options)
  assert.deepEqual(blocks.map((block) => block.files), [files])
  const over = "export function add(left, right) { return left + right }\n"
  const forbidden = "import \"node:fs\"\n"
  assert.deepEqual(await wrapperIds(options, over, "packages/drivers/src/main.ts"), ["max-params"])
  assert.deepEqual(await wrapperIds(options, over, "packages/apps/src/main.ts"), [])
  assert.deepEqual(await wrapperIds(options, forbidden, "packages/drivers/src/main.ts"), ["no-restricted-imports"])
  assert.deepEqual(await wrapperIds(options, forbidden, "packages/capabilities/src/main.ts"), [])
})

test("the wrapper defaults files to TypeScript and Vue and forwards rule options", async () => {
  const blocks = tsRecommendedEslintConfig()
  assert.deepEqual(blocks.map((block) => block.files), [["**/*.{ts,vue}"]])
  const over = "export function add(a, b, c, d) { return a }\n"
  assert.deepEqual(await wrapperIds({}, over, "src/main.ts"), ["max-params"])
  assert.deepEqual(await wrapperIds({}, over, "src/main.vue"), ["max-params"])
  assert.deepEqual(await wrapperIds({}, over, "src/main.js"), [])
  assert.deepEqual(await wrapperIds({ maxParams: false }, over, "src/main.ts"), [])
})
