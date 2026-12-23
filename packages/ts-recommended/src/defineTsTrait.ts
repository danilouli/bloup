import type { TsTrait } from "./typing.ts"

export function defineTsTrait<T extends TsTrait>(trait: T): T {
  return trait
}