import { existsSync, readdirSync } from "node:fs"
import path from "node:path"
import type { FindEntitySchemas } from "./typing.ts"

function resolveDomainsRoot(domainsRoot: string): string {
  if (existsSync(domainsRoot)) return domainsRoot
  const marker = `${path.sep}core${path.sep}src${path.sep}domains`
  const relocated = domainsRoot.replace(marker, `${path.sep}core${path.sep}domain${path.sep}src${path.sep}domains`)
  if (relocated !== domainsRoot && existsSync(relocated)) return relocated
  return domainsRoot
}

export const findEntitySchemas: FindEntitySchemas = async (domainsRoot) => {
  const root = resolveDomainsRoot(domainsRoot)
  if (!existsSync(root)) return []
  const nested = await Promise.all(readdirSync(root, { withFileTypes: true }).map(async (entry) => {
    const fullPath = path.join(root, entry.name)
    if (entry.isDirectory()) return findEntitySchemas(fullPath)
    return entry.isFile() && entry.name === "schema.json" ? [fullPath] : []
  }))
  return nested.flat().sort()
}
