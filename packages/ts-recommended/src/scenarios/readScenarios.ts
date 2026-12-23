import { isRecord, objectDocument, scenarioIdPattern, scenarioIdRule } from "./document.ts"
import type { Scenario } from "./typing.ts"

type ScenarioBuild = { scenarios: Scenario[]; problems: string[]; seen: Set<string> }

export function readScenarios(text: string): { scenarios: Scenario[]; problems: string[] } {
  const document = objectDocument(text)
  if ("problem" in document) return { scenarios: [], problems: [document.problem] }
  return scenariosOf(document.record)
}

function scenariosOf(record: Record<string, unknown>): { scenarios: Scenario[]; problems: string[] } {
  if (record.scenarios === undefined) return { scenarios: [], problems: ["missing scenarios"] }
  if (!Array.isArray(record.scenarios)) return { scenarios: [], problems: ["scenarios must be an array"] }
  return collectAll(record.scenarios)
}

function collectAll(listed: readonly unknown[]): { scenarios: Scenario[]; problems: string[] } {
  const build: ScenarioBuild = { scenarios: [], problems: [], seen: new Set() }
  for (let index = 0; index < listed.length; index += 1) collectScenario(listed[index], index, build)
  return { scenarios: build.scenarios, problems: build.problems }
}

function collectScenario(item: unknown, index: number, build: ScenarioBuild): void {
  if (!isRecord(item)) {
    build.problems.push(`scenarios[${index}] must be an object`)
    return
  }
  const id = stringField(item.id, build.problems, `scenarios[${index}].id`)
  const title = stringField(item.title, build.problems, `scenarios[${index}].title`)
  const outcome = stringField(item.then, build.problems, `scenarios[${index}].then`)
  if (id !== undefined) noteId(id, index, build)
  if (id === undefined || title === undefined || outcome === undefined) return
  build.scenarios.push({ id, title, then: outcome })
}

function stringField(value: unknown, problems: string[], label: string): string | undefined {
  if (typeof value !== "string") {
    problems.push(`${label} must be a string`)
    return undefined
  }
  if (value.length === 0) problems.push(`${label} is empty`)
  return value
}

function noteId(id: string, index: number, build: ScenarioBuild): void {
  if (id.length > 0 && !scenarioIdPattern.test(id)) {
    build.problems.push(`scenarios[${index}].id "${id}" must match ${scenarioIdRule}`)
  }
  if (build.seen.has(id)) build.problems.push(`scenarios[${index}].id "${id}" is duplicated`)
  else build.seen.add(id)
}
