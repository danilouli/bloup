import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import { measureUnitCoverage, unitCoverageProblems, type UnitCoverageRequest } from "../index.ts"

const nodeTest = {
  command: "node",
  args: ["--experimental-strip-types", "--test"],
  testFile: "unit.test.ts",
}

const answer = "export function answer(): string {\n  return \"yes\"\n}\n"
const answerTest = [
  "import assert from \"node:assert/strict\"",
  "import { test } from \"node:test\"",
  "import { answer } from \"./main.ts\"",
  "test(\"answer\", () => assert.equal(answer(), \"yes\"))",
  "",
].join("\n")

function request(root: string, atom: string): UnitCoverageRequest {
  return { root, atom, entry: `${atom}/main.ts`, test: nodeTest, timeoutMs: 30000, limit: 100 }
}

function project(t: TestContext, atom: string, main: string, unit: string): string {
  return writeProject(t, {
    "package.json": "{\"type\":\"module\"}\n",
    [`${atom}/main.ts`]: main,
    [`${atom}/unit.test.ts`]: unit,
  })
}

test("a covered entry reports lines 100, branches 100 and no problem", (t) => {
  const atom = "pkg"
  const root = project(t, atom, `// v8 ignored on purpose\n${answer}`, answerTest)
  const input = request(root, atom)
  assert.deepEqual(measureUnitCoverage(input), { lines: 100, branches: 100 })
  assert.deepEqual(unitCoverageProblems(input), [])
})

test("a file with only top-level code reports lines 100 and branches 100", (t) => {
  const atom = "pkg"
  const main = "export const live = 1\n"
  const unit = [
    "import assert from \"node:assert/strict\"",
    "import { test } from \"node:test\"",
    "import { live } from \"./main.ts\"",
    "test(\"live\", () => assert.equal(live, 1))",
    "",
  ].join("\n")
  const input = request(project(t, atom, main, unit), atom)
  assert.deepEqual(measureUnitCoverage(input), { lines: 100, branches: 100 })
  assert.deepEqual(unitCoverageProblems(input), [])
})

test("an uncalled function reports lines below 100 and a missed branch stays below 100", (t) => {
  const atom = "pkg"
  const main = [
    "export function choose(flag: boolean): string {",
    "  if (flag) return \"yes\"",
    "  return \"no\"",
    "}",
    "export function dead(): string {",
    "  return \"no\"",
    "}",
    "",
  ].join("\n")
  const unit = [
    "import assert from \"node:assert/strict\"",
    "import { test } from \"node:test\"",
    "import { choose } from \"./main.ts\"",
    "test(\"true\", () => assert.equal(choose(true), \"yes\"))",
    "",
  ].join("\n")
  const input = request(project(t, atom, main, unit), atom)
  const measured = measureUnitCoverage(input)
  assert.ok(measured.lines < 100)
  assert.equal(measured.branches, 50)
  assert.deepEqual(unitCoverageProblems(input), [
    `${atom}/main.ts: unit coverage lines ${measured.lines}, branches 50, limit 100 (from ${atom})`,
  ])
})

test("a coverage-ignore pragma is refused when coverage is otherwise complete", (t) => {
  const atom = "pkg"
  for (const tool of ["c8", "v8", "istanbul", "node:coverage"]) {
    const root = project(t, atom, `// ${tool} ignore next\n${answer}`, answerTest)
    const input = request(root, atom)
    assert.deepEqual(measureUnitCoverage(input), { lines: 100, branches: 100 })
    assert.deepEqual(unitCoverageProblems(input), [`${atom}/main.ts: coverage-ignore pragma is refused`])
  }
})

test("a failing test command is a failure and is never reported as full coverage", (t) => {
  const atom = "pkg"
  const unit = [
    "import assert from \"node:assert/strict\"",
    "import { test } from \"node:test\"",
    "import { answer } from \"./main.ts\"",
    "test(\"boom\", () => assert.equal(answer(), \"no\"))",
    "",
  ].join("\n")
  const input = request(project(t, atom, answer, unit), atom)
  const failure = `${atom}/main.ts: test command failed (from ${atom})`
  assert.throws(() => measureUnitCoverage(input), { message: failure })
  assert.deepEqual(unitCoverageProblems(input), [failure])
})
