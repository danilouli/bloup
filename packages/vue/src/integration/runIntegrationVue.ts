import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import type { Bond, TestCommand } from "@bloupdev/ts-recommended"
import { readBondRecords, renderAndListenProblems } from "./bondRecords.ts"

type RecordedRun = {
  root: string
  command: TestCommand
  domain: string
  recordFile: string
  timeoutMs: number
}

type VueInput = {
  root: string
  domain: string
  test: TestCommand
  bonds: readonly Bond[]
  timeoutMs: number
  run?: (input: RecordedRun) => boolean
}

export function runIntegrationVue(input: VueInput): { ok: boolean; problems: string[] } {
  if (!input.bonds.some(vueBond)) return { ok: true, problems: [] }
  return withRecords(input)
}

function vueBond(bond: Bond): boolean {
  return bond.kind === "render" || bond.kind === "listen"
}

function withRecords(input: VueInput): { ok: boolean; problems: string[] } {
  const directory = mkdtempSync(path.join(tmpdir(), "bloup-recipe-vue-"))
  const recordFile = path.join(directory, "records.ndjson")
  try {
    writeFileSync(recordFile, "")
    if (!recorded(input, recordFile)) return { ok: false, problems: [`${input.domain}: integration test failed`] }
    const problems = renderAndListenProblems({
      domain: input.domain,
      bonds: input.bonds,
      records: readBondRecords(recordFile),
    })
    return { ok: problems.length === 0, problems }
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

function recorded(input: VueInput, recordFile: string): boolean {
  const request = {
    root: input.root,
    command: input.test,
    domain: input.domain,
    recordFile,
    timeoutMs: input.timeoutMs,
  }
  if (input.run !== undefined) return input.run(request)
  return spawnRecorded(request)
}

function spawnRecorded(input: RecordedRun): boolean {
  const result = spawnSync(input.command.command, [...input.command.args, `${input.domain}/${input.command.testFile}`], {
    cwd: input.root,
    encoding: "utf8",
    env: recordedEnv(input.recordFile),
    timeout: input.timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
  })
  return result.status === 0
}

function recordedEnv(recordFile: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [name, value] of Object.entries(process.env)) {
    if (!name.startsWith("NODE_TEST_")) env[name] = value
  }
  env.BLOUP_BOND_RECORD = recordFile
  return env
}
