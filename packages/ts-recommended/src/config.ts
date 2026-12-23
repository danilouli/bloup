import { readFileSync } from "node:fs"
import path from "node:path"

export type TsRecommendedConfig = {
  quality: {
    maxCyclomatic: number
    maxCognitive: number
    maxParams: number
    maxLines: number
    minCloneLines: number
    unitCoverage: number
  }
  mutation: {
    samplePerAtom: number
    samplePerIntegrationTest: number
    minScore: number
    maxRepairsPerSurvivor: number
  }
}

export const defaultConfig: TsRecommendedConfig = {
  quality: { maxCyclomatic: 6, maxCognitive: 6, maxParams: 3, maxLines: 120, minCloneLines: 3, unitCoverage: 100 },
  mutation: { samplePerAtom: 10, samplePerIntegrationTest: 5, minScore: 80, maxRepairsPerSurvivor: 3 },
}

const qualityKeys = ["maxCyclomatic", "maxCognitive", "maxParams", "maxLines", "minCloneLines", "unitCoverage"] as const
const mutationKeys = ["samplePerAtom", "samplePerIntegrationTest", "minScore", "maxRepairsPerSurvivor"] as const

export function readTsRecommendedConfig(root: string): TsRecommendedConfig {
  const file = path.join(root, ".bloup", "traits", "config.json")
  const parsed = readDocument(file)
  return {
    quality: { ...defaultConfig.quality, ...numericFields(parsed.quality, qualityKeys, file) },
    mutation: { ...defaultConfig.mutation, ...numericFields(parsed.mutation, mutationKeys, file) },
  }
}

function readDocument(file: string): { quality?: unknown; mutation?: unknown } {
  const parsed = parseJson(file)
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw invalid(file)
  return parsed
}

function parseJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as unknown
  } catch {
    throw invalid(file)
  }
}

function numericFields(section: unknown, keys: readonly string[], file: string): Record<string, number> {
  if (section === undefined) return {}
  if (typeof section !== "object" || section === null || Array.isArray(section)) throw invalid(file)
  const source = section as Record<string, unknown>
  const picked: Record<string, number> = {}
  for (const key of keys) {
    if (!Object.hasOwn(source, key)) continue
    const value = source[key]
    if (typeof value !== "number") throw invalid(file)
    picked[key] = value
  }
  return picked
}

function invalid(file: string): Error {
  return new Error(`ts-recommended config is invalid: ${file}`)
}
