import { readFileSync } from "node:fs"
import { validateEntitySchema } from "../validateEntitySchema/index.ts"
import type { ReadEntitySchema } from "./typing.ts"

export const readEntitySchema: ReadEntitySchema = (schemaPath) => {
  let value: unknown
  try {
    value = JSON.parse(readFileSync(schemaPath, "utf8"))
  } catch (error) {
    throw new Error(`Invalid JSON in ${schemaPath}`, { cause: error })
  }
  validateEntitySchema(value, schemaPath)
  return value
}
