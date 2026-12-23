import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { recordTestFirst } from ".././main.ts"

function testFile(root: string, name: string, body: string): string {
  writeFileSync(path.join(root, "atom", name), [
    "import assert from \"node:assert/strict\"",
    "import { test } from \"node:test\"",
    body,
  ].join("\n"))
  return path.join("atom", name)
}

test("without expects, a ticket records evidence from the requirements: missing repository code is planned", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-test-first-requirements-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const ticket = path.join(root, "ticket")
  mkdirSync(ticket)
  mkdirSync(path.join(root, "atom"))
  writeFileSync(path.join(root, "package.json"), "{\"name\":\"bloup\",\"type\":\"module\"}\n")
  writeFileSync(path.join(ticket, "desc.yml"), "name: t\nworkflow: [testImpl, impl]\n")
  const missing = testFile(root, "unit.test.ts", "import { go } from \"./main.ts\"\ntest(\"go\", () => assert.equal(go(), 1))")
  const behavior = testFile(root, "b.test.ts", "test(\"b\", () => assert.equal(1, 2))")
  assert.deepEqual(recordTestFirst(ticket, [missing, behavior], root, "requirements"), [])
  const evidence = JSON.parse(readFileSync(path.join(ticket, "test-first.json"), "utf8"))
  assert.equal(evidence.files[missing].kind, "planned-code")
  assert.equal(evidence.files[behavior].kind, "behavior")
  assert.throws(() => recordTestFirst(ticket, [missing], root), /Missing expect\.yml/)
})
