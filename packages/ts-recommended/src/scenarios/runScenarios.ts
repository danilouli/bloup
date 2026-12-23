import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { scenarioProblemsFor } from "./matchScenarios.ts"
import { readScenarios } from "./readScenarios.ts"

const skipped = new Set(["node_modules", ".git", "dist", "coverage", ".nuxt"])

export function runScenarios(input: { root: string; domain?: string }): string[] {
  if (input.domain !== undefined) return domainProblems(input.root, input.domain)
  return scenarioFiles(input.root).flatMap((file) => domainProblems(input.root, path.dirname(file)))
}

function domainProblems(root: string, domainArg: string): string[] {
  const domain = path.resolve(root, domainArg)
  if (!isKind(domain, "directory")) return [`${display(root, domain)}: domain folder not found`]
  const scenarioFile = path.join(domain, "scenarios.yml")
  if (!isKind(scenarioFile, "file")) return [`${display(root, scenarioFile)}: missing scenarios.yml`]
  const parsed = readScenarios(readFileSync(scenarioFile, "utf8"))
  const matched = scenarioProblemsFor({ scenarios: parsed.scenarios, tests: readTests(root, domain) })
  const label = display(root, scenarioFile)
  return [...parsed.problems.map((problem) => `${label}: ${problem}`), ...matched]
}

function readTests(root: string, domain: string): { file: string; source: string }[] {
  const files = testFiles(domain)
  if (files.length === 0) return [{ file: display(root, path.join(domain, "int.test.ts")), source: "" }]
  return files.map((file) => ({ file: display(root, file), source: readFileSync(file, "utf8") }))
}

function testFiles(domain: string): string[] {
  const main = path.join(domain, "int.test.ts")
  return isKind(main, "file") ? [main] : []
}

function scenarioFiles(root: string): string[] {
  const found: string[] = []
  collectScenarioFiles(root, found)
  return found.sort()
}

function collectScenarioFiles(dir: string, found: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!skipped.has(entry.name)) collectScenarioFiles(path.join(dir, entry.name), found)
      continue
    }
    if (entry.isFile() && entry.name === "scenarios.yml") found.push(path.join(dir, entry.name))
  }
}

function isKind(file: string, kind: "file" | "directory"): boolean {
  try {
    const stat = statSync(file)
    return kind === "file" ? stat.isFile() : stat.isDirectory()
  } catch {
    return false
  }
}

function display(root: string, file: string): string {
  const relative = path.relative(root, file)
  const outside = relative.startsWith("..") || path.isAbsolute(relative)
  return (outside ? file : relative).split(path.sep).join("/")
}
