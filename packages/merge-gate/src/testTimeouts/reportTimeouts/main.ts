import { existsSync, readFileSync, realpathSync } from "node:fs"
import path from "node:path"
import { traceDirVariable, tracePath } from "../traceRunningTest/index.ts"
import type { TestFailEvent } from "./typing.ts"

export const outsideAnyTest = "outside any test (top level or a before hook)"

function isTimeout(event: TestFailEvent): boolean {
  return event.type === "test:fail" && event.data.details?.error?.failureType === "testTimeoutFailure"
}

function isCpuLimitKill(event: TestFailEvent): boolean {
  return event.type === "test:fail" && event.data.nesting === 0 && event.data.details?.error?.signal === "SIGXCPU"
}

function runningTest(file: string, env: NodeJS.ProcessEnv): string {
  const traceDir = env[traceDirVariable]
  const trace = traceDir === undefined ? null : tracePath(traceDir, file)
  return trace !== null && existsSync(trace) ? readFileSync(trace, "utf8") : outsideAnyTest
}

function deadlineMs(event: TestFailEvent): string {
  return `${/after (\d+)ms/.exec(String(event.data.details?.error?.message ?? ""))?.[1] ?? "?"}ms`
}

function deadline(event: TestFailEvent): string {
  return isCpuLimitKill(event) ? "the CPU-time limit" : deadlineMs(event)
}

function shownPath(file: string): string {
  return existsSync(file) ? path.relative(realpathSync(process.cwd()), realpathSync(file)) : file
}

export function timeoutLine(event: TestFailEvent, env: NodeJS.ProcessEnv = process.env): string {
  const file = event.data.file ?? event.data.name
  const test = event.data.nesting === 0 ? runningTest(file, env) : event.data.name
  return `Timed out after ${deadline(event)}: ${shownPath(file)} › ${test}`
}

export async function* reportTimeouts(source: AsyncIterable<TestFailEvent>): AsyncGenerator<string> {
  const lines: string[] = []
  for await (const event of source) {
    if (isTimeout(event) || isCpuLimitKill(event)) lines.push(timeoutLine(event))
  }
  if (lines.length > 0) yield `\n${lines.join("\n")}\n`
}
