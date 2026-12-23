import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test, type TestContext } from "node:test"
import { pendingTestFirstFiles } from "./main.ts"

const tickets = ".lumpcode/lumps/arch/backlogItems/todo/parent/tickets"

function project(t: TestContext): string {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-pending-test-first-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

function ticket(root: string, name: string, files: Record<string, string>, completed = false): string {
  const dir = `${tickets}/${name}`
  mkdirSync(path.join(root, dir), { recursive: true })
  writeFileSync(path.join(root, dir, "desc.yml"), `name: ${name}\n${completed ? "completedAt: '2026-11-14T10:00:00.000Z'\n" : ""}`)
  const entries = Object.fromEntries(Object.entries(files).map(([file, kind]) => [file, { kind, detail: "", hash: "" }]))
  writeFileSync(path.join(root, dir, "test-first.json"), JSON.stringify({ version: 1, files: entries }))
  return dir
}

test("failing test-first files of another unfinished ticket are skipped", (t) => {
  const root = project(t)
  const current = ticket(root, "a", { "pkg/a/unit.test.ts": "behavior" })
  ticket(root, "b", { "pkg/b/unit.test.ts": "behavior", "pkg/b/int.test.ts": "planned-code", "pkg/b/pass.test.ts": "pass" })
  assert.deepEqual(pendingTestFirstFiles({ root, currentTickets: [current] }), ["pkg/b/int.test.ts", "pkg/b/unit.test.ts"])
})

test("the current ticket's own tests and a completed ticket's tests are never skipped", (t) => {
  const root = project(t)
  const current = ticket(root, "a", { "pkg/shared/unit.test.ts": "behavior" })
  ticket(root, "b", { "pkg/shared/unit.test.ts": "behavior" })
  ticket(root, "done", { "pkg/done/unit.test.ts": "behavior" }, true)
  assert.deepEqual(pendingTestFirstFiles({ root, currentTickets: [current] }), [])
})

test("with no current ticket every unfinished ticket's failing tests are skipped, and no lumps folder skips nothing", (t) => {
  const root = project(t)
  assert.deepEqual(pendingTestFirstFiles({ root, currentTickets: [] }), [])
  ticket(root, "b", { "pkg/b/unit.test.ts": "planned-code" })
  assert.deepEqual(pendingTestFirstFiles({ root, currentTickets: [] }), ["pkg/b/unit.test.ts"])
})
