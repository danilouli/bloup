#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { readTsRecommendedConfig } from "./config.ts"
import { runIntegrationCommand, type DomainIntegrationCheck } from "./integration/runDomainIntegration.ts"
import type { ScriptExtractor } from "./quality/health.ts"
import { runQuality } from "./quality/runQuality.ts"
import { runScenarios } from "./scenarios/runScenarios.ts"

const usage = "usage: bloup-ts <quality|scenarios|integration> ..."

export type RecipeCliHooks = {
  extractScript?: ScriptExtractor
  extraIntegrationChecks?: readonly DomainIntegrationCheck[]
  compileWiring?: (source: string, file?: string) => boolean
}

export async function runRecipeCli(args: string[], hooks?: RecipeCliHooks): Promise<number> {
  if (args[0] === "scenarios") return scenarioCode(args[1])
  if (args[0] === "quality") return qualityCode(args.slice(1), hooks)
  if (args[0] === "integration") return integrationCode(args.slice(1), hooks)
  return failUsage()
}

function scenarioCode(domain: string | undefined): number {
  const problems = runScenarios({ root: process.cwd(), domain })
  for (const problem of problems) console.log(problem)
  return problems.length === 0 ? 0 : 1
}

async function qualityCode(args: string[], hooks?: RecipeCliHooks): Promise<number> {
  const base = qualityBase(args)
  if (base === undefined) return failUsage()
  return runQuality({ ...recipeContext(), base, extractScript: hooks?.extractScript })
}

async function integrationCode(args: string[], hooks?: RecipeCliHooks): Promise<number> {
  const choice = integrationChoice(args)
  if (choice === undefined) return failUsage()
  const context = recipeContext()
  // The wiring proof of a command run stays in the uncommitted cache, not at the repository root.
  return runIntegrationCommand({
    ...context,
    ticketDir: path.join(context.root, ".bloup", ".cache"),
    extraChecks: hooks?.extraIntegrationChecks,
    compileWiring: hooks?.compileWiring,
    ...choice,
  })
}

function recipeContext(): {
  root: string
  config: ReturnType<typeof readTsRecommendedConfig>
  timeoutMs: number
  log: (line: string) => void
} {
  const root = process.cwd()
  return {
    root,
    config: readTsRecommendedConfig(root),
    timeoutMs: fileTimeout(root),
    log: (line) => console.log(line),
  }
}

function failUsage(): number {
  console.log(usage)
  return 1
}

function integrationChoice(args: string[]): { domain?: string; base?: string } | undefined {
  if (args.length === 0) return {}
  if (args.length === 1 && isDomain(args[0])) return { domain: args[0] }
  if (args[0] === "--base" && args.length === 2 && args[1] !== "") return { base: args[1] }
  return undefined
}

function isDomain(value: string | undefined): value is string {
  return value !== undefined && value !== "" && !value.startsWith("-")
}

function qualityBase(args: string[]): string | undefined {
  if (args.length === 0) return "main"
  if (args[0] === "--base" && args.length === 2 && args[1] !== "") return args[1]
  return undefined
}

function fileTimeout(root: string): number {
  const file = path.join(root, "bloup.config.json")
  if (!existsSync(file)) return 120_000
  const parsed = JSON.parse(readFileSync(file, "utf8")) as { test?: { fileTimeoutMs?: unknown } }
  const timeout = parsed.test?.fileTimeoutMs
  if (typeof timeout !== "number") throw new Error(`bloup.config.json test.fileTimeoutMs is invalid: ${file}`)
  return timeout
}

function startedAsCli(): boolean {
  const entry = process.argv[1]
  if (entry === undefined) return false
  return path.resolve(entry) === fileURLToPath(import.meta.url)
}

if (startedAsCli()) process.exitCode = await runRecipeCli(process.argv.slice(2))
