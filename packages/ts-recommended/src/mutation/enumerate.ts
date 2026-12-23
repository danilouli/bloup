import { typescriptMutants } from "./typescriptMutator.ts"
import type { Mutant, MutatorFn, MutatorInput, MutatorName } from "./typing.ts"

const builtinMutators: Readonly<Record<string, MutatorFn>> = {
  typescript: typescriptMutants,
}

export function enumerateMutants(
  input: MutatorInput & { mutator?: MutatorName; mutators?: Readonly<Record<string, MutatorFn>> },
): Mutant[] {
  if (input.mutator === undefined) return []
  const mutator = input.mutators?.[input.mutator] ?? builtinMutators[input.mutator]
  return mutator === undefined ? [] : mutator(input)
}
