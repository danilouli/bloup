import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import { fileURLToPath } from "node:url"
import { writeProject } from "../testing/writeProject.ts"
import { healthProblems, type HealthFinding } from "./health.ts"
import type { QualityLimits } from "./typing.ts"

const limits: QualityLimits = {
  maxCyclomatic: 6,
  maxCognitive: 8,
  maxParams: 3,
  maxLines: 120,
  minCloneLines: 3,
}

function finding(overrides: Partial<HealthFinding>): HealthFinding {
  return {
    path: "src/atom/main.ts",
    name: "keep",
    line: 2,
    cyclomatic: limits.maxCyclomatic,
    cognitive: limits.maxCognitive,
    param_count: limits.maxParams,
    line_count: limits.maxLines,
    ...overrides,
  }
}

function line(name: string, at: number, cyclomatic: number, cognitive: number, params: number, lines: number, path = "src/atom/main.ts"): string {
  return `${path}:${at} ${name} cyclomatic ${cyclomatic} cognitive ${cognitive} params ${params} lines ${lines}`
}

const four = "a: number, b: number, c: number, d: number"
const three = "a: number, b: number, c: number"

function source(lines: readonly string[]): string {
  return `${lines.join("\n")}\n`
}

function problemsFor(t: TestContext, files: Record<string, string>, listed: readonly string[] = Object.keys(files)): Promise<string[]> {
  return healthProblems({ root: writeProject(t, files), files: listed, limits })
}

test("a finding over each limit is reported with all four numbers", async () => {
  const problems = await healthProblems({
    root: "/repo",
    files: ["src/atom/main.ts", "src/atom/helper.ts"],
    limits,
    compute: async () => ({
      findings: [
        finding({ name: "long", path: "src/atom/helper.ts", line: 30, cyclomatic: 0, cognitive: 0, param_count: 0, line_count: 121 }),
        finding({ name: "params", line: 11, cyclomatic: 0, cognitive: 0, param_count: 4, line_count: 0 }),
        finding({ name: "cog", line: 9, cyclomatic: 0, cognitive: 9, param_count: 0, line_count: 0 }),
        finding({ name: "cyclo", line: 4, cyclomatic: 7, cognitive: 0, param_count: 0, line_count: 0 }),
      ],
    }),
  })
  assert.deepEqual(problems, [
    line("long", 30, 0, 0, 0, 121, "src/atom/helper.ts"),
    line("params", 11, 0, 0, 4, 0),
    line("cyclo", 4, 7, 0, 0, 0),
    line("cog", 9, 0, 9, 0, 0),
  ])
})

test("a finding outside the listed files is ignored", async () => {
  const problems = await healthProblems({
    root: "/repo",
    files: ["src/atom/main.ts"],
    limits,
    compute: async () => ({
      findings: [
        finding({ name: "kept", line: 3, cyclomatic: 7, cognitive: 0, param_count: 0, line_count: 0 }),
        finding({ name: "sibling", path: "src/atom/main.ts.bak", cyclomatic: 40, cognitive: 0, param_count: 0, line_count: 0 }),
        finding({ name: "parent", path: "src/atom", cyclomatic: 40, cognitive: 0, param_count: 0, line_count: 0 }),
      ],
    }),
  })
  assert.deepEqual(problems, [line("kept", 3, 7, 0, 0, 0)])
})

test("a finding at every limit is clean", async () => {
  const problems = await healthProblems({
    root: "/repo",
    files: ["src/atom/main.ts"],
    limits,
    compute: async () => ({ findings: [finding({ name: "edge" })] }),
  })
  assert.deepEqual(problems, [])
})

test("compute receives the root and the complexity limits", async () => {
  let seen: unknown
  await healthProblems({
    root: "/repo",
    files: [],
    limits,
    compute: async (options) => {
      seen = options
      return { findings: [] }
    },
  })
  assert.deepEqual(seen, { root: "/repo", maxCyclomatic: 6, maxCognitive: 8, complexity: true })
})

test("a complex function with too many params keeps the single fallow line", async (t) => {
  const sample = "sample.ts"
  const root = writeProject(t, {
    [sample]: source([
      "export function store(a: number, b: number, c: number, d: number): number {",
      "  return a + b + c + d",
      "}",
      "export function checkOne(a: number, b: number, c: number, d: number): number {",
      "  let total = 0",
      "  if (a > 0) total += 1",
      "  if (b > 0) total += 2",
      "  if (c > 0) total += 3",
      "  if (d > 0) total += 4",
      "  if (a > b) total += 5",
      "  if (c > d) total += 6",
      "  if (a === d) total += 7",
      "  return total",
      "}",
    ]),
  })
  const problems = await healthProblems({ root, files: [sample], limits })
  assert.ok(problems.includes(`${sample}:1 store params 4`))
  assert.equal(problems.filter((line) => line.includes("checkOne")).length, 1)
})

test("a four-parameter function is reported and a three-parameter function is clean", async (t) => {
  const problems = await problemsFor(t, {
    "count.ts": source([
      `export function four(${four}): number {`,
      "  return a + b + c + d",
      "}",
      `export function three(${three}): number {`,
      "  return a + b + c",
      "}",
    ]),
  })
  assert.deepEqual(problems, ["count.ts:1 four params 4"])
})

test("an arrow function with four parameters is reported under its binding name", async (t) => {
  const problems = await problemsFor(t, {
    "arrow.ts": source([
      `export const arrow = (${four}): number => a + b + c + d`,
    ]),
  })
  assert.deepEqual(problems, ["arrow.ts:1 arrow params 4"])
})

test("a method with four parameters is reported", async (t) => {
  const problems = await problemsFor(t, {
    "box.ts": source([
      "export class Box {",
      `  method(${four}): number {`,
      "    return a + b + c + d",
      "  }",
      "}",
    ]),
  })
  assert.deepEqual(problems, ["box.ts:2 method params 4"])
})

test("a function expression with four parameters is reported under its binding name", async (t) => {
  const problems = await problemsFor(t, {
    "expr.ts": source([
      `export const expr = function (${four}): number {`,
      "  return a + b + c + d",
      "}",
    ]),
  })
  assert.deepEqual(problems, ["expr.ts:1 expr params 4"])
})

test("a this parameter is left out of the parameter count", async (t) => {
  const problems = await problemsFor(t, {
    "this.ts": source([
      `export function bound(this: { n: number }, ${three}): number {`,
      "  return a + b + c",
      "}",
      `export function wider(this: { n: number }, ${four}): number {`,
      "  return a + d",
      "}",
    ]),
  })
  assert.deepEqual(problems, ["this.ts:4 wider params 4"])
})

test("a default, a pattern, an optional, and a rest parameter each count as one", async (t) => {
  const problems = await problemsFor(t, {
    "varied.ts": source([
      "export function varied(a = 1, { b }: { b: number }, c?: number, ...rest: number[]): number {",
      "  return a + b + (c ?? 0) + rest.length",
      "}",
    ]),
  })
  assert.deepEqual(problems, ["varied.ts:1 varied params 4"])
})

test("a nested function with four parameters is reported", async (t) => {
  const problems = await problemsFor(t, {
    "nested.ts": source([
      "export function outer(): number {",
      `  function inner(${four}): number {`,
      "    return a + b + c + d",
      "  }",
      "  return inner(1, 2, 3, 4)",
      "}",
    ]),
  })
  assert.deepEqual(problems, ["nested.ts:2 inner params 4"])
})

test("a four-parameter function in an unlisted file is ignored", async (t) => {
  const problems = await problemsFor(t, {
    "listed.ts": source([
      `export function shown(${four}): number {`,
      "  return a",
      "}",
    ]),
    "other.ts": source([
      `export function hidden(${four}): number {`,
      "  return a",
      "}",
    ]),
  }, ["listed.ts"])
  assert.deepEqual(problems, ["listed.ts:1 shown params 4"])
})

test("parameter lines are sorted as strings, so line 10 precedes line 2", async (t) => {
  const problems = await problemsFor(t, {
    "sort.ts": source([
      "",
      `export function lineTwo(${four}): number {`,
      "  return a",
      "}",
      "",
      "",
      "",
      "",
      "",
      `export function lineTen(${four}): number {`,
      "  return a",
      "}",
    ]),
  })
  assert.deepEqual(problems, [
    "sort.ts:10 lineTen params 4",
    "sort.ts:2 lineTwo params 4",
  ])
})

test("a fallow finding at maxParams keeps its line and the params line is added", async (t) => {
  const problems = await healthProblems({
    root: writeProject(t, {
      "under.ts": source([
        `export function four(${four}): number {`,
        "  return a + b + c + d",
        "}",
      ]),
    }),
    files: ["under.ts"],
    limits,
    compute: async () => ({
      findings: [
        finding({ path: "under.ts", name: "four", line: 1, cyclomatic: 7, cognitive: 0, param_count: 3, line_count: 3 }),
      ],
    }),
  })
  assert.deepEqual(problems, [
    "under.ts:1 four cyclomatic 7 cognitive 0 params 3 lines 3",
    "under.ts:1 four params 4",
  ])
})

test("@fallow-cli/fallow-node is a runtime dependency of the recipe package", () => {
  const manifest: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> } = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  )
  assert.equal(manifest.dependencies?.["@fallow-cli/fallow-node"], "^3.38.1")
  assert.equal(manifest.devDependencies?.["@fallow-cli/fallow-node"], undefined)
})
