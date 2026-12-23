import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { readTestFirstEvidence, recordTestFirst, testFirstEvidenceProblems, testFirstProblems } from "./main.ts"

type Fixture = { root: string; ticket: string }

function fixture(t: import("node:test").TestContext, planned: string[]): Fixture {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-test-first-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const ticket = path.join(root, "ticket")
  mkdirSync(ticket)
  mkdirSync(path.join(root, "atom"))
  writeFileSync(path.join(root, "package.json"), "{\"type\":\"module\"}\n")
  writeFileSync(path.join(ticket, "expect.yml"), ["files:", ...planned.map((file) => `  ${file}:\n    desc: x`)].join("\n"))
  writeFileSync(path.join(ticket, "desc.yml"), "name: t\nworkflow: [testImpl, impl]\n")
  return { root, ticket }
}

function testFile(root: string, name: string, body: string): string {
  writeFileSync(path.join(root, "atom", name), [
    "import assert from \"node:assert/strict\"",
    "import { test } from \"node:test\"",
    body,
  ].join("\n"))
  return path.join("atom", name)
}

test("tests that fail on planned code or behavior are recorded as valid test-first evidence", (t) => {
  const { root, ticket } = fixture(t, ["atom/main.ts"])
  const missing = testFile(root, "unit.test.ts", "import { go } from \"./main.ts\"\ntest(\"go\", () => assert.equal(go(), 1))")
  const behavior = testFile(root, "b.test.ts", "test(\"b\", () => assert.equal(1, 2))")
  assert.deepEqual(recordTestFirst(ticket, [missing, behavior], root), [])
  const evidence = JSON.parse(readFileSync(path.join(ticket, "test-first.json"), "utf8"))
  assert.equal(evidence.files[missing].kind, "planned-code")
  assert.equal(evidence.files[behavior].kind, "behavior")
  assert.deepEqual(testFirstEvidenceProblems(ticket, root), [])
  writeFileSync(path.join(root, behavior), "// strengthened\n")
  assert.deepEqual(testFirstEvidenceProblems(ticket, root), [])
  rmSync(path.join(root, behavior))
  assert.deepEqual(testFirstEvidenceProblems(ticket, root), [`${behavior}: missing after testImpl recorded it`])
})

test("a skipped test is refused even when the file fails to import", (t) => {
  const { root, ticket } = fixture(t, ["atom/main.ts"])
  const skipCall = ["test", "skip"].join(".")
  const skipped = testFile(root, "unit.test.ts", `import { go } from "./main.ts"\n${skipCall}("go", () => assert.equal(go(), 1))`)
  assert.deepEqual(recordTestFirst(ticket, [skipped], root), [`${skipped}: skipped tests are refused`])
})

test("a broken fixture or unplanned import is refused", (t) => {
  const { root, ticket } = fixture(t, [])
  const unplanned = testFile(root, "unit.test.ts", "import { go } from \"./main.ts\"\ntest(\"go\", () => go())")
  const problems = recordTestFirst(ticket, [unplanned], root)
  assert.equal(problems.length, 2)
  assert.match(problems[0] ?? "", /fails for an unexpected reason: Error \[ERR_MODULE_NOT_FOUND\]/)
  assert.match(problems[1] ?? "", /No test fails before implementation/)
})

test("all-passing tests are not test-first evidence", () => {
  assert.deepEqual(testFirstProblems({ version: 1, files: { "a.test.ts": { kind: "pass", detail: "", hash: "" } } }), [
    "No test fails before implementation; test-first needs at least one failing test",
  ])
})

test("requirements tickets record scope-based planned imports", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-test-first-req-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const ticket = path.join(root, "ticket")
  mkdirSync(ticket)
  mkdirSync(path.join(root, "atom"))
  writeFileSync(path.join(root, "package.json"), "{\"name\":\"@bloup/demo\"}\n")
  writeFileSync(path.join(ticket, "desc.yml"), "name: t\nworkflow: [testImpl, impl]\n")
  const missing = testFile(root, "unit.test.ts", "import { go } from \"@bloup/demo/missing.ts\"\ntest(\"go\", () => assert.equal(go(), 1))")
  assert.deepEqual(recordTestFirst(ticket, [missing], root, "requirements"), [])
  const evidence = readTestFirstEvidence(ticket)
  assert.equal(evidence?.files[missing]?.kind, "planned-code")
})

test("requirements recording treats an empty package name as no workspace scope", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-test-first-empty-name-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const ticket = path.join(root, "ticket")
  mkdirSync(ticket)
  mkdirSync(path.join(root, "atom"))
  writeFileSync(path.join(root, "package.json"), "{\"name\":\"\"}\n")
  writeFileSync(path.join(ticket, "desc.yml"), "name: t\nworkflow: [testImpl, impl]\n")
  const missing = testFile(root, "unit.test.ts", "import { go } from \"./main.ts\"\ntest(\"go\", () => assert.equal(go(), 1))")
  assert.deepEqual(recordTestFirst(ticket, [missing], root, "requirements"), [])
  assert.equal(readTestFirstEvidence(ticket)?.files[missing]?.kind, "planned-code")
})

test("requirements recording works when the workspace has no package manifest", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-test-first-scope-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const ticket = path.join(root, "ticket")
  mkdirSync(ticket)
  mkdirSync(path.join(root, "atom"))
  writeFileSync(path.join(ticket, "desc.yml"), "name: t\nworkflow: [testImpl, impl]\n")
  const missing = testFile(root, "unit.test.ts", "import { go } from \"./main.ts\"\ntest(\"go\", () => assert.equal(go(), 1))")
  assert.deepEqual(recordTestFirst(ticket, [missing], root, "requirements"), [])
  assert.equal(readTestFirstEvidence(ticket)?.files[missing]?.kind, "planned-code")
})

test("timed-out tests are recorded as unexpected failures", (t) => {
  const { root, ticket } = fixture(t, ["atom/main.ts"])
  const slow = testFile(root, "slow.test.ts", "test(\"sleeps\", { timeout: 50 }, async () => { await new Promise((resolve) => setTimeout(resolve, 5000)) })")
  const problems = recordTestFirst(ticket, [slow], root)
  assert.equal(problems.length, 2)
  assert.match(problems[0] ?? "", /unexpected reason: Timed out/)
  assert.match(problems[1] ?? "", /No test fails before implementation/)
  const evidence = readTestFirstEvidence(ticket)
  assert.equal(evidence?.files[slow]?.kind, "unexpected")
})

test("unexpected import problems are returned without the test-first reminder when behavior also fails", (t) => {
  const { root, ticket } = fixture(t, ["atom/main.ts"])
  const behavior = testFile(root, "behavior.test.ts", "test(\"b\", () => assert.equal(1, 2))")
  const broken = testFile(root, "broken.test.ts", "import { go } from \"./missing.ts\"\ntest(\"go\", () => go())")
  const problems = recordTestFirst(ticket, [behavior, broken], root)
  assert.equal(problems.length, 1)
  assert.match(problems[0] ?? "", new RegExp(`^${broken}: fails for an unexpected reason: Error \\[ERR_MODULE_NOT_FOUND\\]`))
})

test("testFirstProblems keeps only unexpected entries when a failing test exists", () => {
  assert.deepEqual(testFirstProblems({
    version: 1,
    files: {
      "a.test.ts": { kind: "behavior", detail: "", hash: "" },
      "b.test.ts": { kind: "unexpected", detail: "boom", hash: "" },
    },
  }), ["b.test.ts: fails for an unexpected reason: boom"])
})

test("a ticket with testImpl must have recorded evidence", (t) => {
  const { ticket, root } = fixture(t, [])
  assert.deepEqual(testFirstEvidenceProblems(ticket, root), ["Missing test-first.json; testImpl must record test-first evidence"])
  writeFileSync(path.join(ticket, "desc.yml"), "name: t\nworkflow: [directImpl]\n")
  assert.deepEqual(testFirstEvidenceProblems(ticket, root), [])
})
