import { readdirSync, statSync } from "node:fs"
import path from "node:path"
import { isMissing } from "../files.ts"

export function sourceFiles(root: string, atom: string): string[] {
  const absolute = path.join(root, atom)
  const info = readStat(absolute)
  if (info === undefined) return []
  if (info.isFile()) return isSource(atom) ? [atom] : []
  const found: string[] = []
  collect(absolute, atom, found)
  return found.sort()
}

function collect(dir: string, relative: string, found: string[]): void {
  for (const name of readdirSync(dir)) {
    const rel = `${relative}/${name}`
    const absolute = path.join(dir, name)
    const info = readStat(absolute)
    if (info === undefined) continue
    if (info.isDirectory()) {
      if (name !== "int.test") collect(absolute, rel, found)
      continue
    }
    if (isSource(rel)) found.push(rel)
  }
}

function isSource(relative: string): boolean {
  const parts = relative.split("/")
  if (parts.includes("int.test")) return false
  const name = parts.at(-1) ?? ""
  if (name.endsWith(".d.ts") || name.endsWith(".test.ts") || name.startsWith("_main.old.")) return false
  return name.endsWith(".ts") || name.endsWith(".vue")
}

function readStat(absolute: string): { isFile(): boolean; isDirectory(): boolean } | undefined {
  try {
    return statSync(absolute)
  } catch (error) {
    if (isMissing(error)) return undefined
    throw error
  }
}
