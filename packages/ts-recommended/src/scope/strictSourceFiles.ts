import type { GetTraits, Json, Path, ScopeCheck, TraitMatch } from "@bloupdev/core"
import { underFolder } from "../files.ts"

const ignoredTrait = "__ignored__"
const strayReason = "not an atom, not inside a folder atom, and not a declared entry or framework file"

type Options = {
  entries: readonly string[] | ((root: string) => readonly string[])
  frameworkFolders?: readonly string[]
}

function resolveEntries(options: Options, root: string): ReadonlySet<string> {
  const entries = typeof options.entries === "function" ? options.entries(root) : options.entries
  return new Set(entries)
}

function inFramework(file: string, folders: readonly string[]): boolean {
  return folders.some((folder) => underFolder(file, folder))
}

function recordOf(data: Json): { [key: string]: Json } | undefined {
  if (data === null || typeof data !== "object" || Array.isArray(data)) return undefined
  return data
}

function entryOf(data: Json): string | undefined {
  const entry = recordOf(data)?.entry
  return typeof entry === "string" ? entry : undefined
}

// src/main.ts is a declared entry. function holds on that folder; the folder stays wiring, not an atom.
function countsAsAtom(name: string, match: TraitMatch, entries: ReadonlySet<string>): boolean {
  if (name === ignoredTrait || match[0] !== true) return false
  const entry = entryOf(match[1])
  return entry === undefined || !entries.has(entry)
}

function holdsAtom(file: string, getTraits: GetTraits, entries: ReadonlySet<string>): boolean {
  for (const [name, match] of getTraits(file)) {
    if (countsAsAtom(name, match, entries)) return true
  }
  return false
}

function insideAtom(file: string, getTraits: GetTraits, entries: ReadonlySet<string>): boolean {
  let slash = file.lastIndexOf("/")
  while (slash > 0) {
    if (holdsAtom(file.slice(0, slash), getTraits, entries)) return true
    slash = file.lastIndexOf("/", slash - 1)
  }
  return false
}

function domainTestSupport(file: string): boolean {
  const parts = file.split("/")
  const domainsAt = parts.lastIndexOf("domains")
  if (domainsAt < 0 || domainsAt > parts.length - 3) return false
  const support = parts.slice(domainsAt + 2).join("/")
  return support === "int.test.ts" || support === "scenarios.yml" || support.startsWith("int.test/")
}

function allowedSource(
  file: string,
  entries: ReadonlySet<string>,
  frameworks: readonly string[],
  getTraits: GetTraits,
): boolean {
  if (entries.has(file) || inFramework(file, frameworks)) return true
  if (holdsAtom(file, getTraits, entries) || insideAtom(file, getTraits, entries)) return true
  return domainTestSupport(file)
}

function strayLines(
  paths: readonly Path[],
  entries: ReadonlySet<string>,
  frameworks: readonly string[],
  getTraits: GetTraits,
): string[] {
  const lines: string[] = []
  for (const entry of paths) {
    if (entry.type !== "file" || !entry.path.includes("/src/")) continue
    if (allowedSource(entry.path, entries, frameworks, getTraits)) continue
    lines.push(`${entry.path}: ${strayReason}`)
  }
  return lines
}

function stringList(value: Json | undefined): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === "string")
}

function shapeLines(file: string, name: string, data: Json): string[] {
  const record = recordOf(data)
  if (record === undefined) return []
  const missing = stringList(record.missing).map((item) => `${file}: missing ${item} (${name})`)
  const unexpected = stringList(record.unexpected).map((item) => `${file}: unexpected ${item} (${name})`)
  return [...missing, ...unexpected]
}

function metadataLines(paths: readonly Path[], getTraits: GetTraits, entries: ReadonlySet<string>): string[] {
  const lines: string[] = []
  for (const entry of paths) {
    for (const [name, match] of getTraits(entry.path)) {
      if (!countsAsAtom(name, match, entries)) continue
      lines.push(...shapeLines(entry.path, name, match[1]))
    }
  }
  return lines
}

export function strictSourceFiles(options: Options): ScopeCheck {
  const frameworks = options.frameworkFolders ?? []
  return ({ root, paths, getTraits }) => {
    const entries = resolveEntries(options, root)
    const lines = [
      ...strayLines(paths, entries, frameworks, getTraits),
      ...metadataLines(paths, getTraits, entries),
    ]
    lines.sort()
    return lines.length === 0 ? [true] : [false, lines]
  }
}
