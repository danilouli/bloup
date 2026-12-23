import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { writeProject } from "./testing/writeProject.ts"
import { defaultConfig, readTsRecommendedConfig } from "./config.ts"

const today = {
  quality: { maxCyclomatic: 6, maxCognitive: 6, maxParams: 3, maxLines: 120, minCloneLines: 3, unitCoverage: 100 },
  mutation: { samplePerAtom: 10, samplePerIntegrationTest: 5, minScore: 80, maxRepairsPerSurvivor: 3 },
}

function invalid(root: string): { message: string } {
  return { message: `ts-recommended config is invalid: ${path.join(root, ".bloup", "traits", "config.json")}` }
}

test("defaultConfig carries today's quality limits, maxLines 120, and the mutation sample", () => {
  assert.deepEqual(defaultConfig, today)
})

test("a partial section override keeps the other fields and does not change defaultConfig", (t) => {
  const before = structuredClone(defaultConfig)
  const root = writeProject(t, {
    ".bloup/traits/config.json": `${JSON.stringify({ quality: { maxLines: 40 }, mutation: { minScore: 50 } })}\n`,
  })
  assert.deepEqual(readTsRecommendedConfig(root), {
    quality: { maxCyclomatic: 6, maxCognitive: 6, maxParams: 3, maxLines: 40, minCloneLines: 3, unitCoverage: 100 },
    mutation: { samplePerAtom: 10, samplePerIntegrationTest: 5, minScore: 50, maxRepairsPerSurvivor: 3 },
  })
  assert.deepEqual(defaultConfig, before)
})

test("an empty document keeps every default", (t) => {
  const root = writeProject(t, { ".bloup/traits/config.json": "{}\n" })
  assert.deepEqual(readTsRecommendedConfig(root), today)
})

test("a missing config file throws the invalid path", (t) => {
  const root = writeProject(t, {})
  assert.throws(() => readTsRecommendedConfig(root), invalid(root))
})

test("a quality field of the wrong type throws the invalid path", (t) => {
  const root = writeProject(t, {
    ".bloup/traits/config.json": `${JSON.stringify({ quality: { unitCoverage: "100" } })}\n`,
  })
  assert.throws(() => readTsRecommendedConfig(root), invalid(root))
})
