import type { EntitySchema } from "../entityTypes.type.ts"

export type ValidateEntitySchema = (value: unknown, schemaPath: string) => asserts value is EntitySchema
