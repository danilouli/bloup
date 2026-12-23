import type { Trait } from "@bloupdev/core"
import { buildImportGraph } from "../importGraph/buildImportGraph/index.ts"
import { runtimeReach } from "../importGraph/runtimeReach/index.ts"

export const defaultLockedPackageDirs: readonly string[] = [
  "packages/drivers",
  "packages/connectors",
  "packages/capabilities",
  "packages/guards",
]

export const defaultReachableOpenDirs: readonly string[] = [
  "packages/core/extensions",
]

export type ReachableCriticalOptions = {
  lockedDirs?: readonly string[]
  openDirs?: readonly string[]
}

export function createReachableCriticalTrait(options?: ReachableCriticalOptions) {
  const lockedDirs = options?.lockedDirs ?? defaultLockedPackageDirs
  const openDirs = options?.openDirs ?? defaultReachableOpenDirs
  const reachedByRoot = new Map<string, Set<string>>()

  function reachedFor(root: string): Set<string> {
    const cached = reachedByRoot.get(root)
    if (cached !== undefined) return cached
    const computed = runtimeReach(buildImportGraph(root), [...lockedDirs])
    reachedByRoot.set(root, computed)
    return computed
  }

  return {
    name: "reachable-critical" as const,
    target: "file" as const,
    check({ path, root }) {
      const underOpen = openDirs.some((dir) => path.path === dir || path.path.startsWith(`${dir}/`))
      if (!underOpen) return [false, {}, ["not under a tracked open directory"]]
      if (!reachedFor(root).has(path.path)) return [false, {}, ["not reached at runtime by locked code"]]
      return [true, { mode: "locked", reason: "reachable-from", typeOnlyExempt: true }]
    },
  } satisfies Trait
}
