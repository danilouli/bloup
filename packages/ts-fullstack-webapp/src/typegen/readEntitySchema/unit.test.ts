import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { readEntitySchema } from "./index.ts"

test("reads and validates an entity schema", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-read-schema-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, "schema.json")
  writeFileSync(file, JSON.stringify({
    $schema: "http://json-schema.org/draft-07/schema#",
    title: "Idea",
    type: "object",
    additionalProperties: false,
    properties: {},
  }))

  assert.equal(readEntitySchema(file).title, "Idea")
})

test("reports malformed JSON with the schema path", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-read-schema-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, "schema.json")
  writeFileSync(file, "{")

  assert.throws(() => readEntitySchema(file), new RegExp(`Invalid JSON in .*schema\\.json`))
})
