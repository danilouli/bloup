import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { findEntitySchemas } from "./index.ts"

test("finds only schema.json files in deterministic path order", async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-find-schemas-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const files = [
    path.join(root, "zeta", "schema.json"),
    path.join(root, "alpha", "nested", "schema.json"),
    path.join(root, "alpha", "schema.json"),
  ]
  for (const file of files) {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, "{}")
  }
  writeFileSync(path.join(root, "alpha", "other.json"), "{}")
  writeFileSync(path.join(root, "alpha", "typing.ts"), "export type Keep = string")

  assert.deepEqual(await findEntitySchemas(root), [...files].sort())
})

test("returns no schemas when the domains directory does not exist", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-missing-schemas-"))
  rmSync(root, { recursive: true, force: true })

  assert.deepEqual(await findEntitySchemas(root), [])
})

test("resolves the retired core/src/domains path to core/domain/src/domains when missing", async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-find-schemas-relocated-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const legacy = path.join(root, "core", "src", "domains")
  const current = path.join(root, "core", "domain", "src", "domains", "demo")
  mkdirSync(current, { recursive: true })
  const schema = path.join(current, "schema.json")
  writeFileSync(schema, "{}")

  assert.deepEqual(await findEntitySchemas(legacy), [schema])
})
