import { existsSync } from "node:fs"
import path from "node:path"
import type { TraitsMapMemory } from "@bloupdev/core"
import { parentOf } from "../files.ts"
import { changedPaths } from "../quality/selectAtoms.ts"

export function selectChangedDomains(input: {
  root: string
  base: string
  memory: TraitsMapMemory
}): string[] {
  return domainsOf(changedPaths(input.root, input.base), input.memory)
}

export function selectIntegrationDomains(root: string, memory: TraitsMapMemory): string[] {
  const found: string[] = []
  for (const [folder, traits] of memory) {
    if (traits.get("domain")?.[0] !== true) continue
    if (!existsSync(path.join(root, folder, "int.test.ts"))) continue
    found.push(folder)
  }
  return found.sort(byPath)
}

function domainsOf(paths: readonly string[], memory: TraitsMapMemory): string[] {
  const chosen = new Set<string>()
  for (const changed of paths) {
    const domain = domainOf(changed, memory)
    if (domain !== undefined) chosen.add(domain)
  }
  return [...chosen].sort(byPath)
}

function domainOf(file: string, memory: TraitsMapMemory): string | undefined {
  let folder = parentOf(file)
  while (folder !== undefined) {
    if (holdsDomain(memory, folder)) return folder
    folder = parentOf(folder)
  }
  return undefined
}

function holdsDomain(memory: TraitsMapMemory, folder: string): boolean {
  return memory.get(folder)?.get("domain")?.[0] === true
}

function byPath(left: string, right: string): number {
  return left.localeCompare(right)
}
