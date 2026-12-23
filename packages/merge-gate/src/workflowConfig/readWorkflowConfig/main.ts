import { readFileSync } from "node:fs"
import path from "node:path"
import type { WorkflowConfig } from "./typing.ts"

type Rule = (value: unknown) => string | null

const configFile = "bloup.config.json"

function integer(min: number, max: number): Rule {
  return (value) => Number.isInteger(value) && Number(value) >= min && Number(value) <= max
    ? null
    : `an integer from ${min} to ${max}`
}

const boolean: Rule = (value) => typeof value === "boolean" ? null : "a boolean"

const strings: Rule = (value) => Array.isArray(value) && value.every((item) => typeof item === "string" && item.length > 0)
  ? null
  : "a list of non-empty strings"

function oneOf(options: readonly string[]): Rule {
  return (value) => options.includes(String(value)) ? null : `one of ${options.join(", ")}`
}

export const workflowConfigRules: Readonly<Record<string, Rule>> = {
  "autoMerge.enabled": boolean,
  "autoMerge.method": oneOf(["squash", "merge", "rebase"]),
  "lump.maxAttempts": integer(1, 10),
  "lump.baseBranches": strings,
  "lump.lockTestsInImpl": boolean,
  "mutation.maxMutants": integer(1, 1000),
  "mutation.minScore": integer(0, 100),
  "mutation.minKills": integer(0, 1000),
  "mutation.maxRepairsPerSurvivor": integer(0, 10),
  "mutation.replayKills": integer(0, 100),
  "mutation.integration": boolean,
  "mutation.enabled": boolean,
  "test.fileTimeoutMs": integer(1000, 600000),
  protectedPaths: strings,
  protectedChanges: strings,
  "capabilities.envAllowlist": strings,
  "capabilities.forbiddenModules": strings,
  "capabilities.reservedLiterals": strings,
  "guards.project": strings,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function leafPaths(value: unknown, prefix: string): string[] {
  if (!isRecord(value)) return [prefix]
  return Object.entries(value).flatMap(([key, child]) => leafPaths(child, prefix === "" ? key : `${prefix}.${key}`))
}

function valueAt(root: unknown, dotted: string): unknown {
  return dotted.split(".").reduce<unknown>((value, key) => isRecord(value) ? value[key] : undefined, root)
}

export function workflowConfigProblems(raw: unknown): string[] {
  const unknown = leafPaths(raw, "")
    .filter((leaf) => !(leaf in workflowConfigRules))
    .map((leaf) => `${leaf === "" ? "the root" : leaf} is not a known setting`)
  const invalid = Object.entries(workflowConfigRules).flatMap(([key, rule]) => {
    const problem = rule(valueAt(raw, key))
    return problem === null ? [] : [`${key} must be ${problem}`]
  })
  return [...unknown, ...invalid]
}

export function parseWorkflowConfig(raw: unknown): WorkflowConfig {
  const problems = workflowConfigProblems(raw)
  if (problems.length > 0) {
    throw new Error(`Invalid ${configFile}:\n- ${problems.join("\n- ")}`)
  }
  return raw as WorkflowConfig
}

export function readWorkflowConfig(root: string = process.cwd()): WorkflowConfig {
  const text = readFileSync(path.join(root, configFile), "utf8")
  return parseWorkflowConfig(JSON.parse(text))
}
