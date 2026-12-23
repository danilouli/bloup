import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { tracePath, traceRunningTest } from "./main.ts"

const preload = pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../testTrace.ts")).href

function directory(t: import("node:test").TestContext): string {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-trace-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  writeFileSync(path.join(root, "package.json"), "{\"type\":\"module\"}\n")
  return root
}

test("the trace file of a test file holds the full name of the last test that started", (t) => {
  const root = directory(t)
  const traceDir = path.join(root, "trace")
  const file = path.join(root, "two.test.ts")
  writeFileSync(file, [
    "import { describe, test } from \"node:test\"",
    "test(\"first\", () => {})",
    "describe(\"group\", () => { test(\"second\", () => {}) })",
    "",
  ].join("\n"))
  const env: NodeJS.ProcessEnv = { ...process.env, BLOUP_TEST_TRACE_DIR: traceDir }
  delete env.NODE_TEST_CONTEXT
  const run = spawnSync(process.execPath, ["--experimental-strip-types", "--import", preload, "--test", file], { cwd: root, env, encoding: "utf8" })
  assert.equal(run.status, 0, run.stdout)
  assert.equal(readFileSync(tracePath(traceDir, file), "utf8"), "group > second")
})

test("nothing is traced outside a test process or without a trace directory", (t) => {
  const root = directory(t)
  const traceDir = path.join(root, "trace")
  traceRunningTest({ BLOUP_TEST_TRACE_DIR: traceDir })
  traceRunningTest({ NODE_TEST_CONTEXT: "child-v8" })
  assert.equal(existsSync(traceDir), false)
})

test("each test file gets its own trace path inside the directory", () => {
  const a = tracePath("/trace", "/repo/a.test.ts")
  assert.equal(path.dirname(a), "/trace")
  assert.notEqual(a, tracePath("/trace", "/repo/b.test.ts"))
  assert.equal(a, tracePath("/trace", "/repo/a.test.ts"))
})
