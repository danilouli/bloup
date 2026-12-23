import path from "node:path"
import type { TestRunClass, TestRunInput } from "./typing.ts"

const loadError = /^# .*(Error|SyntaxError)\b/

function isPlannedFile(file: string, input: TestRunInput): boolean {
  if (input.plannedFiles.includes(file)) return true
  if (input.plannedRoot === undefined) return false
  const relative = path.relative(input.plannedRoot, file)
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative)
}

type PlannedMatch = (line: string, input: TestRunInput) => boolean | undefined

const missingModule: PlannedMatch = (line, input) => {
  const missing = /Cannot find module '([^']+)'/.exec(line)?.[1]
  return missing === undefined ? undefined : isPlannedFile(path.resolve(missing), input)
}

const missingPackage: PlannedMatch = (line, input) => {
  const pkg = /Cannot find package '([^']+)'/.exec(line)?.[1]
  return pkg === undefined ? undefined : input.plannedScope !== undefined && pkg.startsWith(input.plannedScope)
}

const missingExport: PlannedMatch = (line, input) => {
  const module = /The requested module '([^']+)' does not provide an export named/.exec(line)?.[1]
  return module === undefined ? undefined : isPlannedFile(path.resolve(path.dirname(input.testFile), module), input)
}

const plannedMatches: readonly PlannedMatch[] = [missingModule, missingPackage, missingExport]

function plannedModule(line: string, input: TestRunInput): boolean {
  for (const match of plannedMatches) {
    const planned = match(line, input)
    if (planned !== undefined) return planned
  }
  return false
}

export function classifyTestRun(input: TestRunInput): TestRunClass {
  if (input.exitCode === 0) return { kind: "pass", detail: "passes before implementation" }
  const loadErrors = input.output.split("\n").filter((line) => loadError.test(line))
  const unplanned = loadErrors.find((line) => !plannedModule(line, input))
  if (unplanned !== undefined) return { kind: "unexpected", detail: unplanned.replace(/^# /, "") }
  if (loadErrors.length > 0) {
    const source = input.plannedRoot === undefined ? "expect.yml plans" : "the requirements plan"
    return { kind: "planned-code", detail: `imports code that ${source}` }
  }
  return { kind: "behavior", detail: "fails on behavior" }
}
