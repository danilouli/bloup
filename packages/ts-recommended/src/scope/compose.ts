import type { ScopeCheck } from "@bloupdev/core"

export function composeScopeChecks(checks: readonly ScopeCheck[]): ScopeCheck {
  return async (input) => {
    const lines: string[] = []
    for (const check of checks) {
      const result = await check(input)
      if (!result[0]) lines.push(...result[1])
    }
    lines.sort()
    return lines.length === 0 ? [true] : [false, lines]
  }
}
