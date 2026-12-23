import type { EntitySchema } from "../entityTypes.type.ts"

export type GenerateEntityTyping = (schema: EntitySchema) => Promise<string>
