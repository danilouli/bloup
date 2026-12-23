import type { TraitsMapMemory } from "@bloupdev/core"
import { isCriticalInMemory } from "./criticalTrait.ts"

export type PackagePolicy = {
  minAgeDays: number
  blacklist: string[]
  exceptionsList: string[]
  lockedOnly: string[]
}

export type DeclaredDependency = {
  name: string
  version: string
  location: string
}

export type PackageUse = DeclaredDependency & {
  firstPublishedMs: number
}

export type PackageDecision = {
  ok: boolean
  reason: "blacklist" | "local" | "locked-only" | "exception" | "unstable" | "too-new" | "default"
}

export type PackageRegistryAdapter = {
  readDependencies(ref: string): DeclaredDependency[]
  firstPublishedMs(name: string): Promise<number>
  isLocal?(name: string, version: string): boolean
}

export type DecidePackageOptions = {
  isCriticalLocation?: (location: string) => boolean
  isLocal?: (name: string, version: string) => boolean
}

export type CheckPackagesWithAdapterOptions = {
  now?: number
  memory?: TraitsMapMemory
  isCriticalLocation?: (location: string) => boolean
}

const UNSTABLE_TAGS = new Set([
  "nightly",
  "canary",
  "next",
  "alpha",
  "beta",
  "rc",
  "dev",
  "insiders",
  "experimental",
  "unstable",
])

const DAY_MS = 24 * 60 * 60 * 1000

export function isUnstableVersion(spec: string): boolean {
  const bare = spec.trim().replace(/^[\^~>=<\s]+/, "")
  if (UNSTABLE_TAGS.has(bare)) return true
  return bare.includes("-")
}

export function isOldEnough(firstPublished: number, now: number, minAgeDays: number): boolean {
  return now - firstPublished >= minAgeDays * DAY_MS
}

export function lockedOnlyEntry(name: string, lockedOnly: readonly string[]): string | undefined {
  return lockedOnly.find((entry) => (entry.endsWith("/*") ? name.startsWith(entry.slice(0, -1)) : entry === name))
}

export function decidePackage(
  input: PackageUse,
  policy: PackagePolicy,
  now: number,
  options?: DecidePackageOptions,
): PackageDecision {
  if (policy.blacklist.includes(input.name)) return { ok: false, reason: "blacklist" }
  if (options?.isLocal?.(input.name, input.version) === true) return { ok: true, reason: "local" }
  const isCritical = options?.isCriticalLocation?.(input.location) ?? false
  if (lockedOnlyEntry(input.name, policy.lockedOnly) !== undefined && !isCritical) {
    return { ok: false, reason: "locked-only" }
  }
  if (policy.exceptionsList.includes(input.name)) return { ok: true, reason: "exception" }
  if (isUnstableVersion(input.version)) return { ok: false, reason: "unstable" }
  if (!isOldEnough(input.firstPublishedMs, now, policy.minAgeDays)) return { ok: false, reason: "too-new" }
  return { ok: true, reason: "default" }
}

export async function checkPackagesWithAdapter(
  ref: string,
  policy: PackagePolicy,
  adapter: PackageRegistryAdapter,
  options: CheckPackagesWithAdapterOptions = {},
): Promise<string[]> {
  const now = options.now ?? Date.now()
  const isCriticalLocation = options.isCriticalLocation
    ?? (options.memory !== undefined ? (loc: string) => isCriticalInMemory(options.memory!, loc) : () => false)
  const unique = new Map(adapter.readDependencies(ref).map((dep) => [`${dep.location}\0${dep.name}\0${dep.version}`, dep]))
  const failures: string[] = []
  for (const dep of unique.values()) {
    const listed = policy.blacklist.includes(dep.name) || policy.exceptionsList.includes(dep.name)
    const local = adapter.isLocal?.(dep.name, dep.version) === true
    const first = !listed && !local ? await adapter.firstPublishedMs(dep.name) : 0
    const decision = decidePackage({ ...dep, firstPublishedMs: first }, policy, now, {
      isCriticalLocation,
      isLocal: adapter.isLocal,
    })
    if (!decision.ok) failures.push(`${dep.location}: ${dep.name}@${dep.version} (${decision.reason})`)
  }
  return failures
}

export function collectLockedVersions(
  dependencies: readonly DeclaredDependency[],
  names: readonly string[],
): Record<string, string[]> {
  const found: Record<string, string[]> = Object.fromEntries(names.map((name) => [name, []]))
  for (const dep of dependencies) {
    const entry = lockedOnlyEntry(dep.name, names)
    if (entry !== undefined) found[entry]?.push(`${dep.location}: ${dep.name}@${dep.version}`)
  }
  return found
}

export function lockedVersionsChanged(
  before: Record<string, string[]>,
  after: Record<string, string[]>,
  names: readonly string[],
): string[] {
  const changed: string[] = []
  for (const name of names) {
    const left = [...(before[name] ?? [])].sort().join("\n")
    const right = [...(after[name] ?? [])].sort().join("\n")
    if (left !== right) changed.push(name)
  }
  return changed
}
