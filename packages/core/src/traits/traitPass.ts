import type { AnyTrait, IsIgnored, LoadedScope, Path, Target } from "../contracts.ts"
import { ownerScope } from "../load/ownerScope.ts"
import { createCheckTrait, ignoredTrait } from "./checkTrait.ts"
import { createTraitMemory, writeTraitMemory, type TraitsMapMemory } from "./traitMemory.ts"

type Pass = {
  memory: TraitsMapMemory
  scanned: readonly Path[]
  scopes: readonly LoadedScope[]
}

function runOrder(traits: readonly AnyTrait[], target: Target): AnyTrait[] {
  const ofTarget = traits.filter((trait) => trait.target === target)
  return [...ofTarget.filter((trait) => trait.name === ignoredTrait), ...ofTarget.filter((trait) => trait.name !== ignoredTrait)]
}

function isAtom(pass: Pass, folder: string): boolean {
  return [...(pass.memory.get(folder) ?? [])].some(([name, match]) => name !== ignoredTrait && match[0] === true)
}

function flagIsOn(pass: Pass, folder: string): boolean {
  const owner = ownerScope(pass.scopes.map((entry) => entry.scopePath), folder)
  return pass.scopes.find((entry) => entry.scopePath === owner)?.scope.autoIgnoreDirectFolderAtomFiles === true
}

function markDirectFiles(pass: Pass, folder: string): void {
  const prefix = `${folder}/`
  for (const entry of pass.scanned) {
    const direct = entry.type === "file" && entry.path.startsWith(prefix) && !entry.path.slice(prefix.length).includes("/")
    if (!direct) continue
    const traits = pass.memory.get(entry.path) ?? new Map()
    if (traits.get(ignoredTrait)?.[0] !== true) traits.set(ignoredTrait, [true, { parentAtomFolder: folder }])
    pass.memory.set(entry.path, traits)
  }
}

export async function runTraitPass(options: {
  root: string
  traits: readonly AnyTrait[]
  scopes: readonly LoadedScope[]
  scanned: readonly Path[]
  isIgnored: IsIgnored
  log: (line: string) => void
}): Promise<TraitsMapMemory> {
  const pass: Pass = { memory: createTraitMemory(), scanned: options.scanned, scopes: options.scopes }
  const checkTrait = createCheckTrait({ ...options, memory: pass.memory })
  for (const folder of options.scanned.filter((entry) => entry.type === "folder")) {
    for (const trait of runOrder(options.traits, "folder")) await checkTrait(trait.name, folder.path)
    if (isAtom(pass, folder.path) && flagIsOn(pass, folder.path)) markDirectFiles(pass, folder.path)
  }
  for (const file of options.scanned.filter((entry) => entry.type === "file")) {
    for (const trait of runOrder(options.traits, "file")) await checkTrait(trait.name, file.path)
  }
  const failure = checkTrait.failure()
  if (failure !== undefined) throw failure
  writeTraitMemory(options.root, pass.memory)
  return pass.memory
}
