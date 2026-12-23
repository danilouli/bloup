import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test, type TestContext } from "node:test"
import { fileURLToPath } from "node:url"
import { git } from "./testing/git.ts"
import { createTraitMemory, writeTraitMemory } from "./testing/traitMemory.ts"

const cli = fileURLToPath(new URL("./cli.ts", import.meta.url))

const cartScenarios = `scenarios:
  - id: cart-03
    title: refuses to empty an unknown cart
    then: failure and the repository is unchanged
  - id: cart-09
    title: pays the balance
    then: payment recorded
`

function writeProject(t: TestContext, files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "recipe-scenarios-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const [file, text] of Object.entries(files)) {
    const absolute = path.join(root, file)
    mkdirSync(path.dirname(absolute), { recursive: true })
    writeFileSync(absolute, text)
  }
  return root
}

function run(root: string, ...args: string[]) {
  const result = spawnSync(process.execPath, ["--experimental-strip-types", cli, ...args], {
    cwd: root,
    encoding: "utf8",
  })
  const lines = result.stdout.trimEnd() === "" ? [] : result.stdout.trimEnd().split("\n")
  return { code: result.status, lines, err: result.stderr }
}

function validCart(): Record<string, string> {
  return {
    "src/domains/cart/scenarios.yml": cartScenarios,
    "src/domains/cart/int.test.ts": [
      "test(\"cart-03 refuses to empty an unknown cart\", () => {})",
      "test(\"cart-09 pays the balance\", () => {})",
      "",
    ].join("\n"),
    "src/domains/cart/int.test/pay/card.ts": "it(\"cart-09: pays the balance\", () => {})\n",
  }
}

test("scenarios for a domain exits 0 when every id has a literal test, including a support file", (t) => {
  const result = run(writeProject(t, validCart()), "scenarios", "src/domains/cart")
  assert.deepEqual(result, { code: 0, lines: [], err: "" })
})

test("scenarios for a domain exits 1 when a title does not match its id", (t) => {
  const files = validCart()
  files["src/domains/cart/int.test.ts"] = [
    "test(\"cart-03x refuses to empty an unknown cart\", () => {})",
    "test(\"cart-09 pays the balance\", () => {})",
    "",
  ].join("\n")
  const result = run(writeProject(t, files), "scenarios", "src/domains/cart")
  assert.deepEqual(result, {
    code: 1,
    lines: [
      "src/domains/cart/int.test.ts: test \"cart-03x refuses to empty an unknown cart\" has no scenario",
      "src/domains/cart/int.test.ts: cart-03 has no test",
    ],
    err: "",
  })
})

test("scenarios with no domain exits 0 for every valid scenarios.yml and skips node_modules", (t) => {
  const result = run(writeProject(t, {
    ...validCart(),
    "src/domains/empty/scenarios.yml": "scenarios: []\n",
    "node_modules/pkg/scenarios.yml": "scenarios: [\n",
  }), "scenarios")
  assert.deepEqual(result, { code: 0, lines: [], err: "" })
})

test("scenarios with no domain exits 1 when any domain mismatches", (t) => {
  const result = run(writeProject(t, {
    ...validCart(),
    "src/domains/pay/scenarios.yml": "scenarios: []\n",
    "src/domains/pay/int.test.ts": "test(\"pay-01 pays\")\n",
    "node_modules/pkg/scenarios.yml": "scenarios: [\n",
  }), "scenarios")
  assert.deepEqual(result, {
    code: 1,
    lines: ["src/domains/pay/int.test.ts: test \"pay-01 pays\" has no scenario"],
    err: "",
  })
})

test("scenarios exits 1 when the domain folder is missing", (t) => {
  const result = run(writeProject(t, {}), "scenarios", "missing")
  assert.deepEqual(result, { code: 1, lines: ["missing: domain folder not found"], err: "" })
})

test("scenarios exits 1 when the domain has no scenarios.yml", (t) => {
  const result = run(writeProject(t, { "cart/int.test.ts": "test(\"cart-03\")\n" }), "scenarios", "cart")
  assert.deepEqual(result, { code: 1, lines: ["cart/scenarios.yml: missing scenarios.yml"], err: "" })
})

test("scenarios exits 1 when a scenario has no test file", (t) => {
  const result = run(writeProject(t, {
    "cart/scenarios.yml": "scenarios:\n  - id: cart-03\n    title: refuses\n    then: failure\n",
  }), "scenarios", "cart")
  assert.deepEqual(result, { code: 1, lines: ["cart/int.test.ts: cart-03 has no test"], err: "" })
})

test("scenarios exits 1 when a scenario id is invalid and reports the unmatched test", (t) => {
  const result = run(writeProject(t, {
    "cart/scenarios.yml": "scenarios:\n  - id: Cart\n    title: refuses\n    then: failure\n",
    "cart/int.test.ts": "test(\"other\")\n",
  }), "scenarios", "cart")
  assert.deepEqual(result, {
    code: 1,
    lines: [
      "cart/scenarios.yml: scenarios[0].id \"Cart\" must match ^[a-z][a-z0-9-]*$",
      "cart/int.test.ts: test \"other\" has no scenario",
      "cart/int.test.ts: Cart has no test",
    ],
    err: "",
  })
})

const recipeConfig = {
  quality: { maxCyclomatic: 6, maxCognitive: 6, maxParams: 3, maxLines: 120, minCloneLines: 3, unitCoverage: 100 },
  mutation: { samplePerAtom: 10, samplePerIntegrationTest: 5, minScore: 80, maxRepairsPerSurvivor: 3 },
}

const atom = "src/domains/cart/choose"

const coveredMain = "export function choose(flag: boolean): string {\n  return \"yes\"\n}\n"

// The untaken return is an uncovered line; the missed branch stays at 50.
const branchedMain = "export function choose(flag: boolean): string {\n  if (flag) return \"yes\"\n  return \"no\"\n}\n"

const oneBranch = [
  "import assert from \"node:assert/strict\"",
  "import { test } from \"node:test\"",
  "import { choose } from \"./main.ts\"",
  "test(\"true\", () => assert.equal(choose(true), \"yes\"))",
  "",
].join("\n")

const coverageLine = `${atom}/main.ts: unit coverage lines 75, branches 50, limit 100 (from ${atom})`

function traitsSource(): string {
  const href = new URL("./traits/index.ts", import.meta.url).href
  return `export { default } from ${JSON.stringify(href)}\n`
}

function uncoveredBranch(t: TestContext): string {
  const root = writeProject(t, {
    "package.json": "{\"type\":\"module\"}\n",
    "bloup.config.json": `${JSON.stringify({ test: { fileTimeoutMs: 120000 } })}\n`,
    ".bloup/traits/config.json": `${JSON.stringify(recipeConfig)}\n`,
    ".bloup/traits/index.ts": traitsSource(),
    [`${atom}/main.ts`]: coveredMain,
    [`${atom}/index.ts`]: "export { choose } from \"./main.ts\"\n",
    [`${atom}/typing.ts`]: "export type Choice = string\n",
    [`${atom}/unit.test.ts`]: oneBranch,
  })
  const memory = createTraitMemory()
  memory.set(atom, new Map([["function", [true, {
    entry: `${atom}/main.ts`,
    executionKind: "logic",
    bonds: [],
  }]]]))
  for (const name of ["main.ts", "index.ts", "typing.ts", "unit.test.ts"]) {
    memory.set(`${atom}/${name}`, new Map([["__ignored__", [true, { parentAtomFolder: atom }]]]))
  }
  writeTraitMemory(root, memory)
  git(root, ["init", "-b", "main"])
  git(root, ["add", "-A"])
  git(root, ["commit", "-m", "base"])
  git(root, ["checkout", "-b", "work"])
  writeFileSync(path.join(root, atom, "main.ts"), branchedMain)
  git(root, ["add", "-A"])
  git(root, ["commit", "-m", "branch"])
  return root
}

test("an unknown command prints usage and does not validate", (t) => {
  const result = run(writeProject(t, { "cart/scenarios.yml": "scenarios: [\n" }), "bonds")
  assert.deepEqual(result, { code: 1, lines: ["usage: bloup-ts <quality|scenarios|integration> ..."], err: "" })
})

test("quality returns 1 and names the traits cache when it is missing", (t) => {
  const root = writeProject(t, {
    "package.json": "{\"type\":\"module\"}\n",
    "bloup.config.json": `${JSON.stringify({ test: { fileTimeoutMs: 120000 } })}\n`,
    ".bloup/traits/config.json": `${JSON.stringify(recipeConfig)}\n`,
    ".bloup/traits/index.ts": traitsSource(),
  })
  const result = run(root, "quality", "--base", "HEAD")
  assert.deepEqual(result, {
    code: 1,
    lines: ["traits cache not found: run bloup check traits"],
    err: "",
  })
})

function nonWarningErr(err: string): string {
  return err
    .split("\n")
    .filter((line) => line !== "" && !line.startsWith("warning: "))
    .join("\n")
}

test("quality defaults --base to main and reports an uncovered branch", (t) => {
  const result = run(uncoveredBranch(t), "quality")
  assert.deepEqual({ code: result.code, lines: result.lines, err: nonWarningErr(result.err) }, { code: 1, lines: [coverageLine], err: "" })
})

test("quality --base HEAD on a clean worktree selects no atom and exits 0", (t) => {
  const result = run(uncoveredBranch(t), "quality", "--base", "HEAD")
  assert.deepEqual({ code: result.code, lines: result.lines, err: nonWarningErr(result.err) }, { code: 0, lines: [], err: "" })
})

const cartProblem = "src/domains/cart: atom src/domains/cart/choose did not run"
const payProblem = "src/domains/pay: atom src/domains/pay/make did not run"

function idleTest(): string {
  return "import { test } from \"node:test\"\ntest(\"idle\", () => {})\n"
}

function domainData(atoms: string[]) {
  return { atoms, files: ["index.ts", "int.test.ts"], folders: [], missing: [], unexpected: [], bonds: [] }
}

function atomShape(atom: string) {
  return {
    entry: `${atom}/main.ts`,
    executionKind: "logic",
    files: ["main.ts"],
    folders: [],
    missing: [],
    unexpected: [],
    bonds: [],
  }
}

function integrationProject(t: TestContext): string {
  const cart = "src/domains/cart"
  const pay = "src/domains/pay"
  const skip = "src/domains/skip"
  const choose = `${cart}/choose`
  const make = `${pay}/make`
  const skipped = `${skip}/skipped`
  const root = writeProject(t, {
    "package.json": "{\"type\":\"module\"}\n",
    "bloup.config.json": `${JSON.stringify({ test: { fileTimeoutMs: 120000 } })}\n`,
    ".bloup/traits/config.json": `${JSON.stringify(recipeConfig)}\n`,
    ".bloup/traits/index.ts": traitsSource(),
    [`${cart}/index.ts`]: "export const cart = 1\n",
    [`${cart}/int.test.ts`]: idleTest(),
    [`${choose}/main.ts`]: "export function choose(): number {\n  return 1\n}\n",
    [`${pay}/index.ts`]: "export const pay = 1\n",
    [`${pay}/int.test.ts`]: idleTest(),
    [`${make}/main.ts`]: "export function pay(): number {\n  return 1\n}\n",
    [`${skip}/index.ts`]: "export const skip = 1\n",
    [`${skipped}/main.ts`]: "export function skipped(): number {\n  return 1\n}\n",
  })
  const memory = createTraitMemory()
  memory.set(cart, new Map([["domain", [true, domainData([choose])]]]))
  memory.set(choose, new Map([["function", [true, atomShape(choose)]]]))
  memory.set(pay, new Map([["domain", [true, domainData([make])]]]))
  memory.set(make, new Map([["function", [true, atomShape(make)]]]))
  memory.set(skip, new Map([["domain", [true, domainData([skipped])]]]))
  memory.set(skipped, new Map([["function", [true, atomShape(skipped)]]]))
  writeTraitMemory(root, memory)
  git(root, ["init", "-b", "main"])
  git(root, ["add", "-A"])
  git(root, ["commit", "-m", "base"])
  writeFileSync(path.join(root, cart, "index.ts"), "export const cart = 2\n")
  return root
}

test("integration runs one domain, the domains changed since --base, or every domain with an int test", (t) => {
  const root = integrationProject(t)
  const usageLine = "usage: bloup-ts <quality|scenarios|integration> ..."
  assert.deepEqual(run(root, "integration", "--base"), { code: 1, lines: [usageLine], err: "" })
  assert.deepEqual(run(root, "integration", "src/domains/pay"), { code: 1, lines: [payProblem], err: "" })
  assert.deepEqual(run(root, "integration", "--base", "main"), { code: 1, lines: [cartProblem], err: "" })
  assert.deepEqual(run(root, "integration"), { code: 1, lines: [cartProblem, payProblem], err: "" })
})
