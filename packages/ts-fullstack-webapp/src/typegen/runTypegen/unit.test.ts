import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { runTypegen } from "./index.ts"

const schema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  title: "Idea",
  type: "object",
  additionalProperties: false,
  properties: { id: { type: "string" } },
  required: ["id"],
}

function setup(t: { after: (fn: () => void) => void }) {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-run-typegen-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(path.join(root, "idea"), { recursive: true })
  writeFileSync(path.join(root, "idea", "schema.json"), JSON.stringify(schema))
  const logs: string[] = []
  const errors: string[] = []
  return { root, logs, errors, log: (m: string) => logs.push(m), error: (m: string) => errors.push(m) }
}

test("rejects unknown arguments with exit code 4", async (t) => {
  const s = setup(t)
  assert.equal(await runTypegen({ args: ["--nope"], domainsRoot: s.root, log: s.log, error: s.error }), 4)
  assert.deepEqual(s.errors, ["Usage: npm run typegen [-- --check]"])
})

test("writes typings, then reports a clean check", async (t) => {
  const s = setup(t)
  assert.equal(await runTypegen({ args: [], domainsRoot: s.root, log: s.log, error: s.error }), 0)
  assert.deepEqual(s.logs, ["Entity types are up to date (1 schema(s), 1 written)."])
  assert.equal(await runTypegen({ args: ["--check"], domainsRoot: s.root, log: s.log, error: s.error }), 0)
  assert.equal(s.logs[1], "Entity types are up to date (1 schema(s)).")
})

test("check mode exits 1 and lists stale typings", async (t) => {
  const s = setup(t)
  assert.equal(await runTypegen({ args: ["--check"], domainsRoot: s.root, log: s.log, error: s.error }), 1)
  assert.match(s.errors[0] ?? "", /stale\. Run npm run typegen\.\n.*typing\.ts/)
})

test("reports a thrown error with exit code 1", async (t) => {
  const s = setup(t)
  writeFileSync(path.join(s.root, "idea", "schema.json"), "{")
  assert.equal(await runTypegen({ args: [], domainsRoot: s.root, log: s.log, error: s.error }), 1)
  assert.match(s.errors[0] ?? "", /Invalid JSON/)
})

test("stringifies non-Error throws from sync", async (t) => {
  const s = setup(t)
  assert.equal(
    await runTypegen({
      args: [],
      domainsRoot: s.root,
      log: s.log,
      error: s.error,
      sync: async () => {
        throw "sync blew up"
      },
    }),
    1,
  )
  assert.ok((s.errors[0] ?? "").length > 0)
})
