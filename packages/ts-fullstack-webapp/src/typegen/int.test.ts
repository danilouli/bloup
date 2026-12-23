import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"
import { runTypegen, syncEntityTypings } from "./index.ts"

const schema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  title: "Idea",
  type: "object",
  additionalProperties: false,
  properties: { status: { type: "string", enum: ["draft", "published"] } },
  required: ["status"],
}

test("entity-types-01 generation is deterministic and check mode detects drift without writing", async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-typegen-int-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const entity = path.join(root, "voting", "idea")
  const schemaPath = path.join(entity, "schema.json")
  const typingPath = path.join(entity, "typing.ts")
  const atomTyping = path.join(root, "voting", "castVote", "typing.ts")
  mkdirSync(path.dirname(atomTyping), { recursive: true })
  mkdirSync(entity, { recursive: true })
  writeFileSync(schemaPath, JSON.stringify(schema))
  writeFileSync(atomTyping, "export type CastVoteInput = string\n")

  const first = await syncEntityTypings({ domainsRoot: root, check: false })
  const generated = readFileSync(typingPath, "utf8")
  const second = await syncEntityTypings({ domainsRoot: root, check: false })

  assert.deepEqual(first.written, [typingPath])
  assert.deepEqual(second.written, [])
  assert.equal(readFileSync(typingPath, "utf8"), generated)
  assert.equal(readFileSync(atomTyping, "utf8"), "export type CastVoteInput = string\n")
  assert.deepEqual((await syncEntityTypings({ domainsRoot: root, check: true })).stale, [])
  const lines: string[] = []
  const code = await runTypegen({
    args: ["--check"],
    domainsRoot: root,
    log: (message) => lines.push(message),
    error: (message) => lines.push(message),
  })
  assert.equal(code, 0)
  assert.match(lines.join("\n"), /up to date/)

  writeFileSync(schemaPath, JSON.stringify({
    ...schema,
    properties: { status: { type: "string", enum: ["draft", "published", "archived"] } },
  }))
  const drift = await syncEntityTypings({ domainsRoot: root, check: true })

  assert.deepEqual(drift.stale, [typingPath])
  assert.equal(readFileSync(typingPath, "utf8"), generated)
})

test("entity-types-02 validates every schema before writing any generated typing", async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-typegen-invalid-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const validEntity = path.join(root, "idea")
  const invalidEntity = path.join(root, "vote")
  mkdirSync(validEntity, { recursive: true })
  mkdirSync(invalidEntity, { recursive: true })
  writeFileSync(path.join(validEntity, "schema.json"), JSON.stringify(schema))
  writeFileSync(path.join(invalidEntity, "schema.json"), "{")

  await assert.rejects(syncEntityTypings({ domainsRoot: root, check: false }), /Invalid JSON/)
  assert.throws(() => readFileSync(path.join(validEntity, "typing.ts")), /ENOENT/)
  assert.throws(() => readFileSync(path.join(invalidEntity, "typing.ts")), /ENOENT/)
})
