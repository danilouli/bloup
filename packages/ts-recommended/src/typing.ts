import type { Trait } from "@bloupdev/core"
import type { MutatorName } from "./mutation/typing.ts"

export type { MutatorName } from "./mutation/typing.ts"

export type TestCommand = {
  command: string
  args: string[]
  testFile: string
}

export type TsTrait = Trait & {
  test?: TestCommand
  mutator?: MutatorName
  coverage?: boolean
}