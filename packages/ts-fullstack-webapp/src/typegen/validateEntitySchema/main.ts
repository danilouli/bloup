import { Ajv } from "ajv"
import type { ValidateEntitySchema } from "./typing.ts"

const ajv = new Ajv({ allErrors: true })
const draft07 = "http://json-schema.org/draft-07/schema#"

export const validateEntitySchema: ValidateEntitySchema = (value, schemaPath) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Invalid entity schema in ${schemaPath}: expected an object`)
  }
  const candidate = value as Record<string, unknown>
  const validShape = [
    candidate.$schema === draft07,
    typeof candidate.title === "string",
    /^[A-Z][A-Za-z0-9]*$/.test(String(candidate.title)),
    candidate.type === "object",
    candidate.additionalProperties === false,
  ].every(Boolean)
  if (!validShape) {
    throw new Error(`Invalid entity schema in ${schemaPath}: expected draft-07, a PascalCase title, an object root, and additionalProperties false`)
  }
  if (!ajv.validateSchema(value)) {
    throw new Error(`Invalid JSON Schema in ${schemaPath}: ${ajv.errorsText(ajv.errors)}`)
  }
}
