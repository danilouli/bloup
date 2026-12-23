import { spawnSync, type SpawnSyncReturns } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { outsideAnyTest, traceDirVariable, tracePath } from "./index.ts"

export type NodeTestRequest = {
  files: readonly string[]
  timeoutMs: number
  cwd: string
  reporter?: string
}

export type NodeTestRun = {
  status: number
  output: string
  timeouts: string[]
}

const here = path.dirname(fileURLToPath(import.meta.url))
const ext = path.extname(fileURLToPath(import.meta.url))
const srcOrDistRoot = path.resolve(here, "..")
const testTrace = pathToFileURL(path.join(srcOrDistRoot, `testTrace${ext}`)).href
const timeoutReporter = pathToFileURL(path.join(srcOrDistRoot, `timeoutReporter${ext}`)).href
const testDeadline = path.join(here, "testDeadline", `main${ext}`)
const deadlineExpired = 124
const deadlineGraceMs = 5000

type TestSpawn = (
  command: string,
  args?: readonly string[],
  options?: { cwd?: string; encoding?: BufferEncoding; env?: NodeJS.ProcessEnv; maxBuffer?: number },
) => SpawnSyncReturns<string>

function testEnv(traceDir: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, [traceDirVariable]: traceDir }
  delete env.NODE_TEST_CONTEXT
  return env
}

function commandArgs(request: NodeTestRequest): string[] {
  return [
    ...(ext === ".ts" ? ["--experimental-strip-types"] : []),
    "--import", testTrace,
    "--test", `--test-timeout=${request.timeoutMs}`,
    `--test-reporter=${request.reporter ?? "spec"}`, "--test-reporter-destination=stdout",
    `--test-reporter=${timeoutReporter}`, "--test-reporter-destination=stdout",
    ...request.files,
  ]
}

function deadlineArgs(request: NodeTestRequest): string[] {
  const deadlineMs = request.timeoutMs * request.files.length + deadlineGraceMs
  const cpuSeconds = Math.ceil(deadlineMs / 1000) * 2 + 10
  return [
    ...(ext === ".ts" ? ["--experimental-strip-types"] : []),
    testDeadline,
    String(deadlineMs),
    String(cpuSeconds),
    process.execPath,
    ...commandArgs(request),
  ]
}

export function nodeVersionProblem(cwd: string, version: string = process.versions.node): string | null {
  const nvmrc = path.join(cwd, ".nvmrc")
  if (!existsSync(nvmrc)) return null
  const major = readFileSync(nvmrc, "utf8").trim().replace(/^v/, "").split(".")[0]
  if (major === "" || version.split(".")[0] === major) return null
  return `Node ${version} cannot run tests: .nvmrc asks for Node ${major}.`
}

function realFile(file: string): string {
  return existsSync(file) ? realpathSync(file) : file
}

function runningName(traceDir: string, file: string): string {
  const trace = [file, realFile(file)].map((candidate) => tracePath(traceDir, candidate)).find((candidate) => existsSync(candidate))
  return trace === undefined ? outsideAnyTest : readFileSync(trace, "utf8")
}

function shownPath(cwd: string, file: string): string {
  const realCwd = realFile(cwd)
  return path.relative(realCwd, path.resolve(realCwd, path.relative(cwd, file)))
}

function deadlineTimeouts(request: NodeTestRequest, traceDir: string, reported: readonly string[]): string[] {
  return request.files.map((file) => {
    const absolute = path.resolve(request.cwd, file)
    const shown = shownPath(request.cwd, absolute)
    return { shown, line: `Timed out after ${request.timeoutMs}ms: ${shown} › ${runningName(traceDir, absolute)}` }
  }).filter(({ shown }) => !reported.some((line) => line.includes(`: ${shown} › `))).map(({ line }) => line)
}

function finishedRun(request: NodeTestRequest, traceDir: string, result: SpawnSyncReturns<string>): NodeTestRun {
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`
  const reported = output.split("\n").filter((line) => line.startsWith("Timed out after "))
  if (result.status !== deadlineExpired) return { status: result.status ?? 1, output, timeouts: reported }
  const timeouts = [...reported, ...deadlineTimeouts(request, traceDir, reported)]
  return { status: 1, output: `${output}\n${timeouts.join("\n")}\n`, timeouts }
}

export function runNodeTest(request: NodeTestRequest, run: TestSpawn = spawnSync as TestSpawn): NodeTestRun {
  const problem = nodeVersionProblem(request.cwd)
  if (problem !== null) throw new Error(problem)
  const traceDir = mkdtempSync(path.join(tmpdir(), "bloup-test-trace-"))
  try {
    const result = run(process.execPath, deadlineArgs(request), {
      cwd: request.cwd,
      encoding: "utf8",
      env: testEnv(traceDir),
      maxBuffer: 64 * 1024 * 1024,
    })
    return finishedRun(request, traceDir, result)
  } finally {
    rmSync(traceDir, { recursive: true, force: true })
  }
}
