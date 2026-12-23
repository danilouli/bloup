import assert from "node:assert/strict"
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { tracePath } from "../traceRunningTest/index.ts"
import { reportTimeouts, timeoutLine } from "./main.ts"
import type { TestFailEvent } from "./typing.ts"

function timeout(file: string, nesting = 0, name = file): TestFailEvent {
  return {
    type: "test:fail",
    data: { name, file, nesting, details: { error: { failureType: "testTimeoutFailure", message: "test timed out after 120000ms" } } },
  }
}

async function collect(events: TestFailEvent[]): Promise<string> {
  async function* source(): AsyncGenerator<TestFailEvent> {
    yield* events
  }
  let out = ""
  for await (const chunk of reportTimeouts(source())) out += chunk
  return out
}

test("a file killed at the deadline names the test its trace recorded", (t) => {
  const traceDir = realpathSync(mkdtempSync(path.join(tmpdir(), "bloup-report-")))
  t.after(() => rmSync(traceDir, { recursive: true, force: true }))
  const file = path.join(traceDir, "loop.test.ts")
  writeFileSync(file, "")
  writeFileSync(tracePath(traceDir, file), "group > spins")
  const line = timeoutLine(timeout(file), { BLOUP_TEST_TRACE_DIR: traceDir })
  assert.equal(line, `Timed out after 120000ms: ${path.relative(realpathSync(process.cwd()), file)} › group > spins`)
})

test("without a trace the timeout is placed outside any test", () => {
  const line = timeoutLine(timeout("/nowhere/top.test.ts"), {})
  assert.equal(line, "Timed out after 120000ms: /nowhere/top.test.ts › outside any test (top level or a before hook)")
})

test("a file killed at its CPU-time limit names the test its trace recorded", (t) => {
  const traceDir = realpathSync(mkdtempSync(path.join(tmpdir(), "bloup-report-")))
  t.after(() => rmSync(traceDir, { recursive: true, force: true }))
  const file = path.join(traceDir, "loop.test.ts")
  writeFileSync(file, "")
  writeFileSync(tracePath(traceDir, file), "spins")
  const killed: TestFailEvent = {
    type: "test:fail",
    data: { name: file, file, nesting: 0, details: { error: { failureType: "testCodeFailure", message: "test failed", signal: "SIGXCPU" } } },
  }
  const line = timeoutLine(killed, { BLOUP_TEST_TRACE_DIR: traceDir })
  assert.equal(line, `Timed out after the CPU-time limit: ${path.relative(realpathSync(process.cwd()), file)} › spins`)
})

test("a test that fails by another signal is not reported as a timeout", async () => {
  const crashed: TestFailEvent = {
    type: "test:fail",
    data: { name: "/nowhere/a.test.ts", file: "/nowhere/a.test.ts", nesting: 0, details: { error: { failureType: "testCodeFailure", signal: "SIGSEGV" } } },
  }
  assert.equal(await collect([crashed]), "")
})

test("a single test that times out is named by its own event", () => {
  const line = timeoutLine(timeout("/nowhere/a.test.ts", 1, "waits"), {})
  assert.equal(line, "Timed out after 120000ms: /nowhere/a.test.ts › waits")
})

test("the report lists every timeout once at the end and nothing for other failures", async () => {
  const other: TestFailEvent = { type: "test:fail", data: { name: "x", file: "/nowhere/b.test.ts", nesting: 1, details: { error: { failureType: "testCodeFailure" } } } }
  const pass: TestFailEvent = { type: "test:pass", data: { name: "y", file: "/nowhere/b.test.ts", nesting: 1 } }
  assert.equal(await collect([other, pass]), "")
  const out = await collect([timeout("/nowhere/a.test.ts", 1, "first"), other, timeout("/nowhere/c.test.ts", 1, "second")])
  assert.equal(out, [
    "",
    "Timed out after 120000ms: /nowhere/a.test.ts › first",
    "Timed out after 120000ms: /nowhere/c.test.ts › second",
    "",
  ].join("\n"))
})
