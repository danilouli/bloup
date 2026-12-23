import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { git } from "../git/index.ts"
import type { FileChange } from "../readChanges/index.ts"
import type {
  ClassifyMoveOnlyOptions,
  MoveOnlyClassification,
  MoveOnlyContents,
  MoveOnlyPair,
} from "./typing.ts"

const atomEntry = new Set(["main.ts", "main.vue", "typing.ts", "unit.test.ts", "index.ts"])

type Locator = (file: string) => string | null
type Relative = (file: string, root: string) => string | null
type MoveScope = { from: string; to: string; locate: Locator; relative: Relative }
type ClassifyContext = { changes: readonly FileChange[]; contents: MoveOnlyContents }

function normalizeLine(line: string): string {
  const withFrom = line.match(/^(\s*(?:import|export)\b.+?\bfrom\s+)(["'])([^"']*)\2(.*)$/)
  if (withFrom !== null) return `${withFrom[1]}${withFrom[2]}${withFrom[2]}${withFrom[4]}`
  const sideEffect = line.match(/^(\s*import\s+)(["'])([^"']*)\2(.*)$/)
  if (sideEffect !== null) return `${sideEffect[1]}${sideEffect[2]}${sideEffect[2]}${sideEffect[4]}`
  return line
}

export function equivalentMoveContent(before: string, after: string): boolean {
  if (before === after) return true
  return before.split("\n").map(normalizeLine).join("\n") === after.split("\n").map(normalizeLine).join("\n")
}

export function enclosingAtom(file: string): string | null {
  const parts = file.split("/")
  const internal = parts.lastIndexOf("internal")
  if (internal > 0 && internal < parts.length - 1) return parts.slice(0, internal).join("/")
  const base = parts.at(-1)
  if (base !== undefined && atomEntry.has(base)) return parts.slice(0, -1).join("/")
  return null
}

export function atomRelative(file: string, atom: string): string | null {
  const prefix = `${atom}/`
  return file.startsWith(prefix) ? file.slice(prefix.length) : null
}

function enclosingDomainTests(file: string): { domain: string; rel: string } | null {
  if (file === "int.test.ts" || file.endsWith("/int.test.ts")) {
    return { domain: path.posix.dirname(file), rel: "int.test.ts" }
  }
  const marker = "/int.test/"
  const index = file.indexOf(marker)
  if (index < 0) return null
  return { domain: file.slice(0, index), rel: file.slice(index + 1) }
}

function domainOf(file: string): string | null {
  return enclosingDomainTests(file)?.domain ?? null
}

export function domainRelative(file: string, domain: string): string | null {
  const found = enclosingDomainTests(file)
  return found?.domain === domain ? found.rel : null
}

function blobText(blob: string, root: string): string {
  return git(["cat-file", "-p", blob], root)
}

function contentsFromRoot(root: string, changes: readonly FileChange[]): MoveOnlyContents {
  return {
    before: (file) => {
      const change = changes.find((entry) => entry.status === "R" && entry.from === file)
      return change?.fromBlob ? blobText(change.fromBlob, root) : ""
    },
    after: (file) => {
      const change = changes.find((entry) => entry.path === file)
      if (change?.blob) return blobText(change.blob, root)
      const absolute = path.join(root, file)
      return existsSync(absolute) ? readFileSync(absolute, "utf8") : ""
    },
  }
}

function resolveContents(changes: readonly FileChange[], options: ClassifyMoveOnlyOptions): MoveOnlyContents {
  if (options.contents !== undefined) return options.contents
  if (options.root !== undefined) return contentsFromRoot(options.root, changes)
  throw new Error("classifyMoveOnly requires contents or root")
}

function changePaths(change: FileChange): string[] {
  return [change.path, ...(change.from === undefined ? [] : [change.from])]
}

function relatedChanges(from: string, to: string, changes: readonly FileChange[], locate: Locator): FileChange[] {
  return changes.filter((change) =>
    changePaths(change).some((file) => {
      const place = locate(file)
      return place === from || place === to
    }))
}

function endsOfRename(change: FileChange, locate: Locator): MoveOnlyPair | null {
  if (change.from === undefined) return null
  const from = locate(change.from)
  const to = locate(change.path)
  if (from === null || to === null) return null
  return { from, to }
}

function renamePair(change: FileChange, locate: Locator): MoveOnlyPair | null {
  if (change.status !== "R") return null
  const pair = endsOfRename(change, locate)
  return pair === null || pair.from === pair.to ? null : pair
}

function candidatePairs(changes: readonly FileChange[], locate: Locator): MoveOnlyPair[] {
  const pairs = new Map<string, MoveOnlyPair>()
  for (const change of changes) {
    const pair = renamePair(change, locate)
    if (pair !== null) pairs.set(`${pair.from}\0${pair.to}`, pair)
  }
  return [...pairs.values()]
}

export function renameFitsScope(change: FileChange, scope: MoveScope): boolean {
  if (change.status !== "R" || change.from === undefined) return false
  if (scope.locate(change.from) !== scope.from || scope.locate(change.path) !== scope.to) return false
  return scope.relative(change.from, scope.from) === scope.relative(change.path, scope.to)
}

export function changeContentMatches(change: FileChange, contents: MoveOnlyContents): boolean {
  return change.from !== undefined
    && equivalentMoveContent(contents.before(change.from), contents.after(change.path))
}

export function relatedAreMoveOnly(related: readonly FileChange[], scope: MoveScope, contents: MoveOnlyContents): boolean {
  if (related.length === 0) return false
  return related.every((change) => renameFitsScope(change, scope) && changeContentMatches(change, contents))
}

export function underPlace(atom: string, place: string): boolean {
  return atom === place || atom.startsWith(`${place}/`)
}

function coveredAtoms(from: string, moveOnlyAtoms: readonly MoveOnlyPair[]): Set<string> {
  const covered = new Set<string>()
  for (const atom of moveOnlyAtoms) {
    if (!underPlace(atom.from, from)) continue
    covered.add(atom.from)
    covered.add(atom.to)
  }
  return covered
}

function atomTouchesDomain(atom: string, pair: MoveOnlyPair): boolean {
  return underPlace(atom, pair.from) || underPlace(atom, pair.to)
}

function uncoveredAtomInChange(change: FileChange, pair: MoveOnlyPair, covered: Set<string>): boolean {
  return changePaths(change).some((file) => {
    const atom = enclosingAtom(file)
    return atom !== null && atomTouchesDomain(atom, pair) && !covered.has(atom)
  })
}

function hasUncoveredAtom(changes: readonly FileChange[], pair: MoveOnlyPair, covered: Set<string>): boolean {
  return changes.some((change) => uncoveredAtomInChange(change, pair, covered))
}

function isMoveOnlyAtom(pair: MoveOnlyPair, context: ClassifyContext): boolean {
  const scope = { from: pair.from, to: pair.to, locate: enclosingAtom, relative: atomRelative }
  return relatedAreMoveOnly(relatedChanges(pair.from, pair.to, context.changes, enclosingAtom), scope, context.contents)
}

function isMoveOnlyDomain(pair: MoveOnlyPair, context: ClassifyContext, moveOnlyAtoms: readonly MoveOnlyPair[]): boolean {
  const scope = { from: pair.from, to: pair.to, locate: domainOf, relative: domainRelative }
  const related = relatedChanges(pair.from, pair.to, context.changes, domainOf)
  if (!relatedAreMoveOnly(related, scope, context.contents)) return false
  return !hasUncoveredAtom(context.changes, pair, coveredAtoms(pair.from, moveOnlyAtoms))
}

function classifyAtoms(context: ClassifyContext): MoveOnlyPair[] {
  return candidatePairs(context.changes, enclosingAtom).filter((pair) => isMoveOnlyAtom(pair, context))
}

function classifyDomains(context: ClassifyContext, moveOnlyAtoms: readonly MoveOnlyPair[]): MoveOnlyPair[] {
  return candidatePairs(context.changes, domainOf)
    .filter((pair) => isMoveOnlyDomain(pair, context, moveOnlyAtoms))
}

export function classifyMoveOnly(
  changes: readonly FileChange[],
  options: ClassifyMoveOnlyOptions = {},
): MoveOnlyClassification {
  const context = { changes, contents: resolveContents(changes, options) }
  const atoms = classifyAtoms(context)
  return { atoms, domains: classifyDomains(context, atoms) }
}
