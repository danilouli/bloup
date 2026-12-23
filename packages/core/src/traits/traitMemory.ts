import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import type { TraitMatch, TraitName } from "../contracts.ts"

export type TraitsMapMemory = Map<string, Map<TraitName, TraitMatch>>

const cacheFile = path.join(".bloup", ".cache", "traits.json")

export function createTraitMemory(): TraitsMapMemory {
  return new Map()
}

export function writeTraitMemory(root: string, memory: TraitsMapMemory): void {
  const json: Record<string, Record<TraitName, TraitMatch>> = {}
  for (const file of [...memory.keys()].sort()) json[file] = Object.fromEntries(memory.get(file) ?? [])
  const absolute = path.join(root, cacheFile)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, `${JSON.stringify(json, null, 2)}\n`)
}

export function readTraitMemory(root: string): TraitsMapMemory {
  const absolute = path.join(root, cacheFile)
  if (!existsSync(absolute)) throw new Error("traits cache not found: run bloup check traits")
  const json = JSON.parse(readFileSync(absolute, "utf8")) as Record<string, Record<TraitName, TraitMatch>>
  return new Map(Object.entries(json).map(([file, traits]) => [file, new Map(Object.entries(traits))]))
}
