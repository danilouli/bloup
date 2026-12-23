import ts from "typescript"
import type { Scenario } from "./typing.ts"

export type TestTitle = { title: string; literal: boolean }

type Problem =
  | { kind: "missing"; id: string }
  | { kind: "computed" }
  | { kind: "extra"; title: string }
  | { kind: "collision"; title: string; ids: string[] }

type Analysis = { problems: Problem[]; covered: ReadonlySet<string> }

export function testTitles(source: string): TestTitle[] {
  const file = ts.createSourceFile("int.test.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const titles: TestTitle[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && isTestCallee(node.expression)) titles.push(titleOf(node.arguments.at(0)))
    ts.forEachChild(node, visit)
  }
  visit(file)
  return titles
}

export function scenarioProblems(input: {
  file: string
  source: string
  scenarios: readonly Scenario[]
}): string[] {
  return analyze(input.source, input.scenarios).problems.map((problem) => format(input.file, problem))
}

export function scenarioProblemsFor(input: {
  tests: readonly { file: string; source: string }[]
  scenarios: readonly Scenario[]
}): string[] {
  if (input.tests.length === 0) {
    return scenarioProblems({ file: "int.test.ts", source: "", scenarios: input.scenarios })
  }
  const reports = input.tests.map((entry) => ({
    file: entry.file,
    analysis: analyze(entry.source, input.scenarios),
  }))
  const only = reports[0]
  if (reports.length === 1 && only !== undefined) return only.analysis.problems.map((problem) => format(only.file, problem))
  return combine(reports)
}

function analyze(source: string, scenarios: readonly Scenario[]): Analysis {
  const ids = uniqueIds(scenarios)
  const covered = new Set<string>()
  const problems: Problem[] = []
  for (const title of testTitles(source)) noteTitle(title, ids, covered, problems)
  for (const id of ids) {
    if (!covered.has(id)) problems.push({ kind: "missing", id })
  }
  return { problems, covered }
}

function combine(reports: readonly { file: string; analysis: Analysis }[]): string[] {
  const covered = new Set<string>()
  for (const report of reports) {
    for (const id of report.analysis.covered) covered.add(id)
  }
  const lines: string[] = []
  for (const report of reports) {
    for (const problem of report.analysis.problems) {
      if (problem.kind !== "missing") lines.push(format(report.file, problem))
    }
  }
  const first = reports[0]
  if (first === undefined) return lines
  for (const problem of first.analysis.problems) {
    if (problem.kind === "missing" && !covered.has(problem.id)) lines.push(format(first.file, problem))
  }
  return lines
}

function noteTitle(title: TestTitle, ids: readonly string[], covered: Set<string>, problems: Problem[]): void {
  if (!title.literal) {
    problems.push({ kind: "computed" })
    return
  }
  const matched = ids.filter((id) => titleMatches(title.title, id))
  if (matched.length > 1) {
    problems.push({ kind: "collision", title: title.title, ids: matched })
    for (const id of matched) covered.add(id)
    return
  }
  const [id] = matched
  if (id !== undefined) {
    covered.add(id)
    return
  }
  problems.push({ kind: "extra", title: title.title })
}

function titleMatches(title: string, id: string): boolean {
  if (!title.startsWith(id)) return false
  const next = title.charAt(id.length)
  return next === "" || next === " " || next === ":"
}

function uniqueIds(scenarios: readonly Scenario[]): string[] {
  const ids: string[] = []
  const seen = new Set<string>()
  for (const scenario of scenarios) {
    if (seen.has(scenario.id)) continue
    seen.add(scenario.id)
    ids.push(scenario.id)
  }
  return ids
}

function format(file: string, problem: Problem): string {
  if (problem.kind === "missing") return `${file}: ${problem.id} has no test`
  if (problem.kind === "computed") return `${file}: test titles must be literals`
  if (problem.kind === "extra") return `${file}: test "${problem.title}" has no scenario`
  const last = problem.ids[problem.ids.length - 1] ?? ""
  return `${file}: test "${problem.title}" matches ${problem.ids.slice(0, -1).join(", ")} and ${last}`
}

function isTestCallee(node: ts.Node): boolean {
  return ts.isIdentifier(node) && (node.text === "test" || node.text === "it")
}

function titleOf(argument: ts.Expression | undefined): TestTitle {
  if (argument !== undefined && (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument))) {
    return { title: argument.text, literal: true }
  }
  return { title: "", literal: false }
}
