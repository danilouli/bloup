export type RunTypegenInput = {
  args: readonly string[]
  domainsRoot: string
  log: (message: string) => void
  error: (message: string) => void
  sync?: typeof import("../syncEntityTypings/index.ts").syncEntityTypings
}

export type RunTypegen = (input: RunTypegenInput) => Promise<number>
