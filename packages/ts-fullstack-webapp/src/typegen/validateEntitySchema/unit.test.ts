import assert from "node:assert/strict"
import { test } from "node:test"
import { validateEntitySchema } from "./index.ts"

const valid = {
  $schema: "http://json-schema.org/draft-07/schema#",
  title: "Idea",
  type: "object",
  additionalProperties: false,
  properties: { id: { type: "string" } },
  required: ["id"],
}

test("accepts a draft-07 object entity with local definitions", () => {
  const schema = {
    ...valid,
    $defs: { IdeaId: { type: "string" } },
    properties: { id: { $ref: "#/$defs/IdeaId" } },
  }

  assert.doesNotThrow(() => validateEntitySchema(schema, "idea/schema.json"))
})

test("accepts domain annotations that are not validation keywords", () => {
  assert.doesNotThrow(() => validateEntitySchema({
    ...valid,
    "x-domain-note": "An idea can be voted on after publication",
  }, "idea/schema.json"))
})

test("reports every JSON Schema validation error", () => {
  const schema = {
    ...valid,
    properties: { id: { type: 123 } },
    required: "id",
  }

  assert.throws(
    () => validateEntitySchema(schema, "broken/schema.json"),
    /required must be array, data\/properties\/id\/type must be equal.*must be array.*anyOf/,
  )
})

test("rejects invalid entity contracts with their schema path", async (t) => {
  const cases: [string, unknown][] = [
    ["a non-object schema", null],
    ["a missing dialect", { ...valid, $schema: undefined }],
    ["an unsupported dialect", { ...valid, $schema: "https://json-schema.org/draft/2020-12/schema" }],
    ["a non-PascalCase title", { ...valid, title: "idea" }],
    ["a non-object root", { ...valid, type: "array" }],
    ["an open root", { ...valid, additionalProperties: true }],
    ["an invalid JSON Schema", { ...valid, required: "id" }],
  ]

  for (const [name, schema] of cases) {
    await t.test(name, () => {
      assert.throws(() => validateEntitySchema(schema, "broken/schema.json"), /broken\/schema\.json/)
    })
  }
})
