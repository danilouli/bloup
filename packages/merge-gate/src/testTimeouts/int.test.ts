import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { reportTimeouts, traceRunningTest } from "./index.ts"

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

test("the trace preload and the timeout reporter together name the test a killed file was running", (t) => {
  assert.equal(typeof traceRunningTest, "function")
  assert.equal(typeof reportTimeouts, "function")
  const root = mkdtempSync(path.join(tmpdir(), "bloup-timeouts-int-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  writeFileSync(path.join(root, "package.json"), "{\"type\":\"module\"}\n")
  writeFileSync(path.join(root, "ok.test.ts"), "import { test } from \"node:test\"\ntest(\"fine\", () => {})\n")
  writeFileSync(path.join(root, "loop.test.ts"), [
    "import { describe, test } from \"node:test\"",
    "describe(\"outer\", () => { test(\"spins\", () => { while (true) {} }) })",
    "",
  ].join("\n"))
  const env: NodeJS.ProcessEnv = { ...process.env, BLOUP_TEST_TRACE_DIR: path.join(root, "trace") }
  delete env.NODE_TEST_CONTEXT
  const run = spawnSync("/bin/sh", ["-c", "ulimit -S -c 0; ulimit -S -t 4; exec \"$@\"", "sh", process.execPath,
    "--experimental-strip-types",
    "--import", pathToFileURL(path.join(src, "testTrace.ts")).href,
    "--test", "--test-timeout=1500",
    "--test-reporter=spec", "--test-reporter-destination=stdout",
    `--test-reporter=${pathToFileURL(path.join(src, "timeoutReporter.ts")).href}`, "--test-reporter-destination=stdout",
    "ok.test.ts", "loop.test.ts",
  ], { cwd: root, env, encoding: "utf8" })
  assert.equal(run.status, 1)
  const lines = run.stdout.trimEnd().split("\n")
  assert.match(lines.at(-1) ?? "", /^Timed out after (1500ms|the CPU-time limit): loop\.test\.ts › outer > spins$/)
  assert.equal(lines.filter((line) => line.startsWith("Timed out after ")).length, 1)
})
