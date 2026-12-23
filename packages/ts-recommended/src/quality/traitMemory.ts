import { readFileSync } from "node:fs"
import path from "node:path"
import type { TraitMatch, TraitsMapMemory } from "@bloupdev/core"

const cacheName = [".bloup", ".cache", "traits.json"]

export function readTraitMemory(root: string): TraitsMapMemory {
  const text = cacheText(path.join(root, ...cacheName))
  return memoryFrom(JSON.parse(text) as Record<string, Record<string, TraitMatch>>)
}

function cacheText(absolute: string): string {
  try {
    return readFileSync(absolute, "utf8")
  } catch (error) {
    const missing = typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
    if (!missing) throw error
    throw new Error("traits cache not found: run bloup check traits")
  }
}

function memoryFrom(stored: Record<string, Record<string, TraitMatch>>): TraitsMapMemory {
  const memory: TraitsMapMemory = new Map()
  for (const file of Object.keys(stored)) {
    const traits = stored[file] ?? {}
    memory.set(file, new Map(Object.entries(traits)))
  }
  return memory
}
