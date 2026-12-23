import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { syncEntityTypings } from "./index.ts"

const schema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  title: "Idea",
  type: "object",
  additionalProperties: false,
  properties: { id: { type: "string" } },
  required: ["id"],
}

test("writes a missing typing and then reports a clean check", async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-sync-schema-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const entity = path.join(root, "voting", "idea")
  const typing = path.join(entity, "typing.ts")
  mkdirSync(entity, { recursive: true })
  writeFileSync(path.join(entity, "schema.json"), JSON.stringify(schema))

  assert.deepEqual(await syncEntityTypings({ domainsRoot: root, check: false }), {
    checked: 1,
    stale: [],
    written: [typing],
  })
  assert.equal(existsSync(typing), true)
  assert.match(readFileSync(typing, "utf8"), /export interface Idea/)
  assert.deepEqual(await syncEntityTypings({ domainsRoot: root, check: true }), {
    checked: 1,
    stale: [],
    written: [],
  })
})

test("reports a missing typing without writing in check mode", async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-check-schema-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const entity = path.join(root, "idea")
  mkdirSync(entity, { recursive: true })
  writeFileSync(path.join(entity, "schema.json"), JSON.stringify(schema))

  const result = await syncEntityTypings({ domainsRoot: root, check: true })

  assert.deepEqual(result.stale, [path.join(entity, "typing.ts")])
  assert.equal(existsSync(path.join(entity, "typing.ts")), false)
})
