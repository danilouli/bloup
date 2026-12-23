import type { JSONSchema } from "json-schema-to-typescript"

export type EntitySchema = JSONSchema & {
  $schema: string
  title: string
  type: "object"
  additionalProperties: false
}

export type GeneratedEntityTyping = {
  typingPath: string
  content: string
}
