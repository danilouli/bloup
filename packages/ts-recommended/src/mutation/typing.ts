export type MutatorName = "typescript" | "wiring" | (string & {})

export type Mutant = {
  id: string
  atom: string
  file: string
  start: number
  end: number
  replacement: string
  sourceHash: string
}

export type MutatorInput = {
  root: string
  atom: string
  file: string
  source: string
}

export type MutatorFn = (input: MutatorInput) => Mutant[]
