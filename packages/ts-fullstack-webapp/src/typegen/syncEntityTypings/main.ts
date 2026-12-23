import { existsSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { findEntitySchemas } from "../findEntitySchemas/index.ts"
import { generateEntityTyping } from "../generateEntityTyping/index.ts"
import { readEntitySchema } from "../readEntitySchema/index.ts"
import type { GeneratedEntityTyping } from "../entityTypes.type.ts"
import type { SyncEntityTypingsInput, SyncEntityTypingsResult } from "./typing.ts"

export async function syncEntityTypings({
  domainsRoot,
  check,
}: SyncEntityTypingsInput): Promise<SyncEntityTypingsResult> {
  const schemaPaths = await findEntitySchemas(domainsRoot)
  const generated: GeneratedEntityTyping[] = []
  for (const schemaPath of schemaPaths) {
    const schema = readEntitySchema(schemaPath)
    generated.push({
      typingPath: path.join(path.dirname(schemaPath), "typing.ts"),
      content: await generateEntityTyping(schema),
    })
  }
  const stale: string[] = []
  const written: string[] = []
  generated.forEach((output) => {
    const current = existsSync(output.typingPath) ? readFileSync(output.typingPath, "utf8") : null
    if (current === output.content) return
    if (check) {
      stale.push(output.typingPath)
      return
    }
    writeFileSync(output.typingPath, output.content)
    written.push(output.typingPath)
  })
  return { checked: generated.length, stale, written }
}
