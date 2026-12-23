import { spawnSync } from "node:child_process"
import { createRequire } from "node:module"
import path from "node:path"
import type { TraitMatch, TraitsMapMemory } from "@bloupdev/core"
import { parentOf } from "../files.ts"
import type { TestCommand, TsTrait } from "../typing.ts"
import { sourceFiles } from "./sourceFiles.ts"

export type SelectedAtom = {
  path: string
  entry: string
  test?: TestCommand
  coverage: boolean
  files: string[]
}

type HeldTrait = { trait: TsTrait; match: TraitMatch }

export function selectChangedAtoms(input: {
  root: string
  base: string
  memory: TraitsMapMemory
  traits?: readonly TsTrait[]
}): SelectedAtom[] {
  const traits = input.traits ?? readTraitDefinitions(input.root)
  const chosen = new Map<string, SelectedAtom>()
  for (const changed of changedPaths(input.root, input.base)) {
    const atom = atomFor(changed, input.root, input.memory, traits)
    if (atom !== undefined && !chosen.has(atom.path)) chosen.set(atom.path, atom)
  }
  return [...chosen.values()].sort((left, right) => left.path.localeCompare(right.path))
}

export function changedPaths(root: string, base: string): string[] {
  const lines = [
    ...gitLines(root, ["diff", "--name-only", base]),
    ...gitLines(root, ["ls-files", "--others", "--exclude-standard"]),
  ]
  return [...new Set(lines)].sort()
}

export function readTraitDefinitions(root: string): readonly TsTrait[] {
  const loaded = createRequire(import.meta.url)(traitsIndex(root)) as { default?: unknown }
  return traitList(loaded.default)
}

export function traitsIndex(root: string): string {
  return path.join(root, ".bloup", "traits", "index.ts")
}

export function traitList(value: unknown): readonly TsTrait[] {
  if (!Array.isArray(value)) throw new Error(".bloup/traits/index.ts: the default export must be a list of traits")
  return value as TsTrait[]
}

function atomFor(changed: string, root: string, memory: TraitsMapMemory, traits: readonly TsTrait[]): SelectedAtom | undefined {
  const fileTrait = holding(memory, changed, traits, "file")
  if (fileTrait !== undefined) return toAtom(changed, root, fileTrait)
  let folder = parentOf(changed)
  while (folder !== undefined) {
    const folderTrait = holding(memory, folder, traits, "folder")
    if (folderTrait !== undefined) return toAtom(folder, root, folderTrait)
    folder = parentOf(folder)
  }
  return undefined
}

function holding(memory: TraitsMapMemory, file: string, traits: readonly TsTrait[], target: TsTrait["target"]): HeldTrait | undefined {
  const stored = memory.get(file)
  if (stored === undefined) return undefined
  for (const trait of traits) {
    if (trait.target !== target || trait.name === "__ignored__") continue
    const match = stored.get(trait.name)
    if (match?.[0] === true) return { trait, match }
  }
  return undefined
}

function toAtom(atomPath: string, root: string, found: HeldTrait): SelectedAtom {
  return {
    path: atomPath,
    entry: found.trait.target === "file" ? atomPath : entryPath(atomPath, found.match),
    test: found.trait.test,
    coverage: found.trait.coverage === true,
    files: sourceFiles(root, atomPath),
  }
}

function entryPath(atomPath: string, match: TraitMatch): string {
  const data = match[1]
  if (typeof data !== "object" || data === null || Array.isArray(data)) return atomPath
  return typeof data.entry === "string" ? data.entry : atomPath
}

function gitLines(root: string, args: readonly string[]): string[] {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" })
  if (result.status !== 0) throw new Error(result.stderr || result.error?.message || "git failed")
  return result.stdout.split("\n").filter((line) => line !== "")
}
