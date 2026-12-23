import { existsSync } from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import type { AnyTrait } from "../contracts.ts"

const traitsFile = ".bloup/traits/index.ts"
const traitName = /^[A-Za-z0-9_-]+$/

async function importTraits(root: string): Promise<unknown> {
  const module = (await import(pathToFileURL(path.join(root, traitsFile)).href)) as { default?: unknown }
  return module.default
}

function checkNames(traits: readonly AnyTrait[]): void {
  const seen = new Set<string>()
  for (const { name } of traits) {
    if (typeof name !== "string" || !traitName.test(name)) {
      throw new Error(`${traitsFile}: trait name ${JSON.stringify(name)} must match ${traitName}`)
    }
    if (seen.has(name)) throw new Error(`${traitsFile}: trait "${name}" is defined twice`)
    seen.add(name)
  }
}

export async function loadTraits(root: string): Promise<AnyTrait[]> {
  if (!existsSync(path.join(root, traitsFile))) return []
  const traits = await importTraits(root)
  if (!Array.isArray(traits)) throw new Error(`${traitsFile}: the default export must be a list of traits`)
  checkNames(traits as AnyTrait[])
  return traits as AnyTrait[]
}
