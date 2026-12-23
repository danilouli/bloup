export type MoveOnlyPair = {
  from: string
  to: string
}

export type MoveOnlyClassification = {
  atoms: MoveOnlyPair[]
  domains: MoveOnlyPair[]
}

export type MoveOnlyContents = {
  before: (path: string) => string
  after: (path: string) => string
}

export type ClassifyMoveOnlyOptions = {
  contents?: MoveOnlyContents
  root?: string
}
