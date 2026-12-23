import type { AnyTrait, Json, Target, Trait } from "../contracts.ts"

export function trait<K extends Target>(name: string, target: K, check: Trait<Json, Json, K>["check"]): AnyTrait {
  return { name, target, check } as AnyTrait
}

export function holds(): [true, Json] {
  return [true, {}]
}
