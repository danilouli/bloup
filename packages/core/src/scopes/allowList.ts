import type { GetTraits, Path, Scope } from "../contracts.ts"
import { ignoredTrait } from "../traits/checkTrait.ts"

export function allowListProblems(input: { scope: Scope; paths: readonly Path[]; getTraits: GetTraits }): string[] {
  if (input.scope.traits === undefined) return []
  const allowed = new Set(input.scope.traits)
  const problems: string[] = []
  for (const entry of input.paths) {
    for (const [name, match] of input.getTraits(entry.path)) {
      if (name === ignoredTrait || match[0] !== true || allowed.has(name)) continue
      problems.push(`trait "${name}" is outside this scope at ${entry.path}`)
    }
  }
  return problems
}
