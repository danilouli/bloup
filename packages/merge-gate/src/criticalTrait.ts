import path from "node:path"
import type { Json, Trait, TraitsMapMemory } from "@bloupdev/core"
import type { FileChange } from "./changes/index.ts"
import { matchesPattern } from "./workflowConfig/index.ts"

export type CriticalMode = "locked" | "add-only"

export type CriticalMetadata = {
  mode: CriticalMode
  reason: string
  requiresDoc?: string
  typeOnlyExempt?: boolean
}

export type CriticalTraitOptions = {
  locked?: readonly string[]
  addOnly?: readonly string[]
  exceptions?: readonly string[]
  blowUpFile?: string
  requiresDocByPattern?: Readonly<Record<string, string>>
}

export type TraitBlocker = {
  path: string
  reason: string
  mode: CriticalMode
  source: "base" | "head"
  trait: string
}

export type GateChange = Pick<FileChange, "status" | "path" | "from">

export type TraitAutoMergeInput = {
  changes: readonly GateChange[]
  baseMemory: TraitsMapMemory
  headMemory: TraitsMapMemory
  traitNames?: readonly string[]
  blowUpFile?: string
  isTypeOnly?: (change: GateChange) => boolean
}

export type TraitAutoMergeResult = {
  blocked: boolean
  blowup: boolean
  blockers: TraitBlocker[]
}

const defaultTraitNames = ["critical", "reachable-critical"]

export function createCriticalTrait(options: CriticalTraitOptions) {
  const locked = options.locked ?? []
  const addOnly = options.addOnly ?? []
  const exceptions = options.exceptions ?? []
  const blowUpFile = options.blowUpFile ?? "blow-up.json"
  const docRules = Object.entries(options.requiresDocByPattern ?? {})

  return {
    name: "critical" as const,
    target: "file" as const,
    check({ path: entry }) {
      const file = entry.path
      if (path.posix.basename(file) === blowUpFile) {
        return [true, { mode: "locked", reason: "blow-up" }]
      }
      if (exceptions.length > 0 && matchesPattern(file, exceptions)) {
        return [false, {}, ["matched critical exception"]]
      }
      const requiresDoc = docRules.find(([pattern]) => matchesPattern(file, [pattern]))?.[1]
      if (locked.length > 0 && matchesPattern(file, locked)) {
        const meta: CriticalMetadata = requiresDoc === undefined
          ? { mode: "locked", reason: "protected-path" }
          : { mode: "locked", reason: "protected-path", requiresDoc }
        return [true, meta]
      }
      if (addOnly.length > 0 && matchesPattern(file, addOnly)) {
        const meta: CriticalMetadata = requiresDoc === undefined
          ? { mode: "add-only", reason: "protected-change" }
          : { mode: "add-only", reason: "protected-change", requiresDoc }
        return [true, meta]
      }
      return [false, {}, ["path is not critical"]]
    },
  } satisfies Trait
}

export function ancestorPaths(filePath: string): string[] {
  const normalized = filePath.split(path.sep).join("/")
  const parts = normalized.split("/").filter((part) => part.length > 0)
  const paths: string[] = []
  for (let i = parts.length; i >= 1; i -= 1) {
    paths.push(parts.slice(0, i).join("/"))
  }
  return paths
}

function asCriticalMetadata(data: Json): CriticalMetadata | undefined {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return undefined
  const mode = data.mode
  const reason = data.reason
  if ((mode !== "locked" && mode !== "add-only") || typeof reason !== "string") return undefined
  const meta: CriticalMetadata = { mode, reason }
  if (typeof data.requiresDoc === "string") meta.requiresDoc = data.requiresDoc
  if (typeof data.typeOnlyExempt === "boolean") meta.typeOnlyExempt = data.typeOnlyExempt
  return meta
}

export function criticalHitInMemory(
  memory: TraitsMapMemory,
  targetPath: string,
  traitNames: readonly string[] = defaultTraitNames,
): { trait: string; metadata: CriticalMetadata } | undefined {
  for (const candidate of ancestorPaths(targetPath)) {
    const stored = memory.get(candidate)
    if (stored === undefined) continue
    for (const name of traitNames) {
      const match = stored.get(name)
      if (match?.[0] !== true) continue
      const metadata = asCriticalMetadata(match[1])
      if (metadata !== undefined) return { trait: name, metadata }
    }
  }
  return undefined
}

export function isCriticalInMemory(
  memory: TraitsMapMemory,
  targetPath: string,
  traitNames: readonly string[] = defaultTraitNames,
): boolean {
  return criticalHitInMemory(memory, targetPath, traitNames) !== undefined
}

function checkChangeSide(
  change: GateChange,
  targetPath: string,
  source: "base" | "head",
  memory: TraitsMapMemory,
  traitNames: readonly string[],
  isTypeOnly?: (change: GateChange) => boolean,
): TraitBlocker | undefined {
  const hit = criticalHitInMemory(memory, targetPath, traitNames)
  if (hit === undefined) return undefined
  if (hit.metadata.mode === "add-only" && change.status === "A") return undefined
  if (hit.metadata.typeOnlyExempt === true && change.status === "M" && isTypeOnly?.(change) === true) return undefined
  return {
    path: targetPath,
    reason: hit.metadata.reason,
    mode: hit.metadata.mode,
    source,
    trait: hit.trait,
  }
}

export function evaluateTraitAutoMerge(input: TraitAutoMergeInput): TraitAutoMergeResult {
  const traitNames = input.traitNames ?? defaultTraitNames
  const blowUpFile = input.blowUpFile ?? "blow-up.json"
  const blockers: TraitBlocker[] = []
  const seen = new Set<string>()

  const push = (blocker: TraitBlocker | undefined): void => {
    if (blocker === undefined) return
    const key = `${blocker.path}\0${blocker.reason}`
    if (seen.has(key)) return
    seen.add(key)
    blockers.push(blocker)
  }

  for (const change of input.changes) {
    if (path.posix.basename(change.path) === blowUpFile && change.status !== "D") {
      push({ path: change.path, reason: "blow-up", mode: "locked", source: "head", trait: "critical" })
      continue
    }
    const basePath = change.from ?? change.path
    push(checkChangeSide(change, basePath, "base", input.baseMemory, traitNames, input.isTypeOnly))
    if (change.status !== "D") {
      push(checkChangeSide(change, change.path, "head", input.headMemory, traitNames, input.isTypeOnly))
    }
  }

  return {
    blocked: blockers.length > 0,
    blowup: blockers.some((blocker) => blocker.reason === "blow-up"),
    blockers,
  }
}
