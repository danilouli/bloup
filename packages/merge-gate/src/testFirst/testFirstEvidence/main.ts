import { createHash } from "node:crypto"
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import path from "node:path"
import { runNodeTest } from "../../testTimeouts/runNodeTest.ts"
import { readWorkflowConfig } from "../../workflowConfig/index.ts"
import { classifyTestRun } from "../classifyTestRun/index.ts"
import { skippedTestFileProblems } from "../skippedTests/index.ts"
import { readContractFiles, ticketWorkflow } from "../ticketContracts/index.ts"
import type { TestFirstEntry, TestFirstEvidence } from "./typing.ts"

export const testFirstFile = "test-first.json"

const defaultFileTimeoutMs = 120_000

function timeoutFor(root: string): number {
  const file = path.join(root, "bloup.config.json")
  return existsSync(file) ? readWorkflowConfig(root).test.fileTimeoutMs : defaultFileTimeoutMs
}

function hash(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex")
}

function runTestFile(file: string, root: string): { exitCode: number; output: string; timeouts: string[] } {
  const run = runNodeTest({
    files: [file],
    timeoutMs: timeoutFor(root),
    cwd: root,
    reporter: "tap",
  })
  return { exitCode: run.status, output: run.output, timeouts: run.timeouts }
}

type Planned = { plannedFiles: readonly string[]; plannedRoot?: string; plannedScope?: string }

function entryFor(file: string, planned: Planned, root: string): TestFirstEntry {
  const absolute = realpathSync(path.resolve(root, file))
  const run = runTestFile(absolute, root)
  const verdict = run.timeouts.length > 0
    ? { kind: "unexpected" as const, detail: run.timeouts.join("; ") }
    : classifyTestRun({ testFile: absolute, exitCode: run.exitCode, output: run.output, ...planned })
  return { ...verdict, hash: hash(absolute) }
}

function workspaceScope(root: string): string | undefined {
  const manifest = path.join(root, "package.json")
  if (!existsSync(manifest)) return undefined
  const name: unknown = (JSON.parse(readFileSync(manifest, "utf8")) as { name?: unknown }).name
  return typeof name === "string" && name !== "" ? `@${name.replace(/^@/, "").split("/")[0]}/` : undefined
}

function plannedFor(ticketDir: string, root: string, contract: "expects" | "requirements"): Planned {
  if (contract === "requirements") return { plannedFiles: [], plannedRoot: root, plannedScope: workspaceScope(root) }
  return { plannedFiles: readContractFiles(ticketDir, "expect.yml").map((file) => path.resolve(root, file)) }
}

export function testFirstProblems(evidence: TestFirstEvidence): string[] {
  const entries = Object.entries(evidence.files)
  const unexpected = entries
    .filter(([, entry]) => entry.kind === "unexpected")
    .map(([file, entry]) => `${file}: fails for an unexpected reason: ${entry.detail}`)
  const failing = entries.some(([, entry]) => entry.kind === "behavior" || entry.kind === "planned-code")
  return failing ? unexpected : [...unexpected, "No test fails before implementation; test-first needs at least one failing test"]
}

export function recordTestFirst(
  ticketDir: string,
  testFiles: readonly string[],
  root: string = process.cwd(),
  contract: "expects" | "requirements" = "expects",
): string[] {
  const planned = plannedFor(ticketDir, realpathSync(root), contract)
  const files = Object.fromEntries(testFiles.map((file) => [file, entryFor(file, planned, root)]))
  const evidence: TestFirstEvidence = { version: 1, files }
  writeFileSync(path.join(ticketDir, testFirstFile), `${JSON.stringify(evidence, null, 2)}\n`)
  return [...skippedTestFileProblems(testFiles, root), ...testFirstProblems(evidence)]
}

export function readTestFirstEvidence(ticketDir: string): TestFirstEvidence | null {
  const file = path.join(ticketDir, testFirstFile)
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as TestFirstEvidence : null
}

export function testFirstEvidenceProblems(ticketDir: string, root: string = process.cwd()): string[] {
  const evidence = readTestFirstEvidence(ticketDir)
  if (evidence === null) {
    return ticketWorkflow(ticketDir).includes("testImpl") ? [`Missing ${testFirstFile}; testImpl must record test-first evidence`] : []
  }
  const missing = Object.keys(evidence.files)
    .filter((file) => !existsSync(path.resolve(root, file)))
    .map((file) => `${file}: missing after testImpl recorded it`)
  return [...testFirstProblems(evidence), ...missing]
}
