import type { Mutant } from "./typing.ts"
import { hashText } from "./typescriptMutator.ts"

export function sampleMutants(mutants: readonly Mutant[], atomSourceHash: string, count: number): Mutant[] {
  if (mutants.length <= count) return [...mutants].sort(byId)
  return mutants
    .map((mutant) => ({ mutant, key: hashText(atomSourceHash + mutant.id) }))
    .sort((left, right) => compare(left.key, right.key) || byId(left.mutant, right.mutant))
    .slice(0, Math.max(0, count))
    .map((ranked) => ranked.mutant)
}

function compare(left: string, right: string): number {
  if (left < right) return -1
  if (left > right) return 1
  return 0
}

function byId(left: Mutant, right: Mutant): number {
  return compare(left.id, right.id)
}
