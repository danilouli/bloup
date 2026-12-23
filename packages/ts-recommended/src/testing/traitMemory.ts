import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import type { TraitMatch, TraitsMapMemory } from "@bloupdev/core"

export function createTraitMemory(): TraitsMapMemory {
  return new Map()
}

export function writeTraitMemory(root: string, memory: TraitsMapMemory): void {
  const file = path.join(root, ".bloup", ".cache", "traits.json")
  mkdirSync(path.dirname(file), { recursive: true })
  const out: Record<string, Record<string, TraitMatch>> = {}
  for (const key of [...memory.keys()].sort()) {
    const entry = memory.get(key)
    if (entry === undefined) continue
    out[key] = Object.fromEntries(entry.entries())
  }
  writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`)
}
