import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import type { TestCommand } from "../typing.ts"
import { coverageReportFromV8, fileCoverage, type CoverageMeasure } from "./v8Coverage.ts"

export type { CoverageMeasure, CoverageReport } from "./v8Coverage.ts"

export type UnitCoverageRequest = {
  root: string
  atom: string
  entry: string
  test: TestCommand
  timeoutMs: number
  limit: number
}

const pragma = /(?:c8|v8|istanbul|node:coverage)\s+ignore\b/

class UnitTestFailed extends Error {
  constructor(entry: string, atom: string) {
    super(`${entry}: test command failed (from ${atom})`)
  }
}

export function measureUnitCoverage(request: UnitCoverageRequest): CoverageMeasure {
  const coverageDir = mkdtempSync(path.join(tmpdir(), "bloup-recipe-cov-"))
  try {
    const env: NodeJS.ProcessEnv = { ...process.env, NODE_V8_COVERAGE: coverageDir }
    delete env.NODE_TEST_CONTEXT
    const result = spawnSync(process.execPath, [...request.test.args, `${request.atom}/${request.test.testFile}`], {
      cwd: request.root,
      encoding: "utf8",
      env,
      timeout: request.timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
    })
    if (result.status !== 0) throw new UnitTestFailed(request.entry, request.atom)
    return fileCoverage(coverageReportFromV8(coverageDir, request.root), path.join(request.root, request.entry))
  } finally {
    rmSync(coverageDir, { recursive: true, force: true })
  }
}

function limitProblem(request: UnitCoverageRequest, measured: CoverageMeasure): string {
  const { lines, branches } = measured
  return `${request.entry}: unit coverage lines ${lines}, branches ${branches}, limit ${request.limit} (from ${request.atom})`
}

export function unitCoverageProblems(request: UnitCoverageRequest): string[] {
  const problems: string[] = []
  try {
    const measured = measureUnitCoverage(request)
    if (measured.lines < request.limit || measured.branches < request.limit) {
      problems.push(limitProblem(request, measured))
    }
  } catch (error) {
    if (!(error instanceof UnitTestFailed)) throw error
    problems.push(error.message)
  }
  const text = readFileSync(path.join(request.root, request.entry), "utf8")
  if (pragma.test(text)) problems.push(`${request.entry}: coverage-ignore pragma is refused`)
  return problems
}
