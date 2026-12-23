import assert from "node:assert/strict"
import { test } from "node:test"
import { classifyTestRun } from "./main.ts"

const testFile = "/repo/pkg/src/a/unit.test.ts"
const planned = ["/repo/pkg/src/a/main.ts"]

function kind(exitCode: number, output: string): string {
  return classifyTestRun({ testFile, exitCode, output, plannedFiles: planned }).kind
}

test("a passing file and a behavior failure are told apart", () => {
  assert.equal(kind(0, ""), "pass")
  assert.equal(kind(1, "not ok 1 - a\n  code: 'ERR_ASSERTION'\n"), "behavior")
  assert.equal(kind(1, "not ok 1 - a\n  error: 'x is not a function'\n  name: 'TypeError'\n"), "behavior")
})

test("a missing module or export that expect.yml plans is expected", () => {
  assert.equal(kind(1, "# Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/repo/pkg/src/a/main.ts' imported from x\n"), "planned-code")
  assert.equal(kind(1, "# SyntaxError: The requested module './main.ts' does not provide an export named 'go'\n"), "planned-code")
})

test("without expects, missing code inside the repository or a workspace package counts as planned", () => {
  const run = (output: string) => classifyTestRun({ testFile, exitCode: 1, output, plannedFiles: [], plannedRoot: "/repo", plannedScope: "@bloup/" })
  assert.deepEqual(run("# Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/repo/pkg/src/b/main.ts' imported from x\n"), {
    kind: "planned-code",
    detail: "imports code that the requirements plan",
  })
  assert.equal(run("# SyntaxError: The requested module '../b/main.ts' does not provide an export named 'go'\n").kind, "planned-code")
  assert.equal(run("# Error [ERR_MODULE_NOT_FOUND]: Cannot find package '@bloup/core-domain' imported from x\n").kind, "planned-code")
})

test("without expects, missing code outside the repository or an npm package is still unexpected", () => {
  const run = (output: string) => classifyTestRun({ testFile, exitCode: 1, output, plannedFiles: [], plannedRoot: "/repo", plannedScope: "@bloup/" })
  assert.equal(run("# Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/elsewhere/main.ts' imported from x\n").kind, "unexpected")
  assert.equal(run("# Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/repo' imported from x\n").kind, "unexpected")
  assert.equal(run("# Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'zod' imported from x\n").kind, "unexpected")
  assert.equal(run("# SyntaxError [ERR_INVALID_TYPESCRIPT_SYNTAX]: Unexpected token\n").kind, "unexpected")
})

test("load failures that expect.yml does not explain are unexpected", () => {
  const unexpected = (output: string) => classifyTestRun({ testFile, exitCode: 1, output, plannedFiles: planned })
  assert.deepEqual(unexpected("# Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/repo/pkg/src/b/main.ts' imported from x\n"), {
    kind: "unexpected",
    detail: "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/repo/pkg/src/b/main.ts' imported from x",
  })
  assert.equal(unexpected("# Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'zod' imported from x\n").kind, "unexpected")
  assert.equal(unexpected("# SyntaxError [ERR_INVALID_TYPESCRIPT_SYNTAX]: Unexpected token\n").kind, "unexpected")
  assert.equal(unexpected("# SyntaxError: The requested module '../b/main.ts' does not provide an export named 'go'\n").kind, "unexpected")
})
