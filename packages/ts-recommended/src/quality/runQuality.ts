import path from "node:path"
import { pathToFileURL } from "node:url"
import type { TraitsMapMemory } from "@bloupdev/core"
import type { TsRecommendedConfig } from "../config.ts"
import type { TsTrait } from "../typing.ts"
import { duplicationProblems } from "./duplication.ts"
import { healthProblems, type ScriptExtractor } from "./health.ts"
import { changedPaths, selectChangedAtoms, traitList, traitsIndex, type SelectedAtom } from "./selectAtoms.ts"
import { readTraitMemory } from "./traitMemory.ts"
import { unitCoverageProblems } from "./unitCoverage.ts"

const missingCache = "traits cache not found: run bloup check traits"

type Loaded = { memory: TraitsMapMemory; traits: readonly TsTrait[] }

type QualityRun = {
  root: string
  base: string
  config: TsRecommendedConfig
  timeoutMs: number
  log: (line: string) => void
  load?: () => Loaded
  select?: typeof selectChangedAtoms
  extractScript?: ScriptExtractor
}

export function runQuality(input: QualityRun): Promise<number> {
  return finish(input)
}

async function finish(input: QualityRun): Promise<number> {
  const loaded = await loadContext(input)
  if (loaded === undefined) return 1
  const problems = await collectProblems(input, loaded)
  for (const problem of problems) input.log(problem)
  return problems.length === 0 ? 0 : 1
}

async function loadContext(input: QualityRun): Promise<Loaded | undefined> {
  try {
    if (input.load !== undefined) return input.load()
    const memory = readTraitMemory(input.root)
    return { memory, traits: await importTraits(input.root) }
  } catch (error) {
    if (!(error instanceof Error) || error.message !== missingCache) throw error
    input.log(missingCache)
    return undefined
  }
}

async function importTraits(root: string): Promise<readonly TsTrait[]> {
  const loaded = (await import(pathToFileURL(traitsIndex(root)).href)) as { default?: unknown }
  return traitList(loaded.default)
}

async function collectProblems(input: QualityRun, loaded: Loaded): Promise<string[]> {
  const select = input.select ?? selectChangedAtoms
  const atoms = select({ root: input.root, base: input.base, memory: loaded.memory, traits: loaded.traits })
  const problems: string[] = []
  for (const atom of atoms) problems.push(...await atomProblems(input, atom))
  problems.push(...await duplicationProblems({
    root: input.root,
    base: input.base,
    files: changedPaths(input.root, input.base),
    minLines: input.config.quality.minCloneLines,
  }))
  return problems
}

async function atomProblems(input: QualityRun, atom: SelectedAtom): Promise<string[]> {
  const problems = await healthProblems({
    root: input.root,
    files: atom.files,
    limits: input.config.quality,
    extractScript: input.extractScript,
  })
  if (!atom.coverage || atom.test === undefined) return problems
  problems.push(...unitCoverageProblems({
    root: input.root,
    atom: atom.path,
    entry: atom.entry,
    test: atom.test,
    timeoutMs: input.timeoutMs,
    limit: input.config.quality.unitCoverage,
  }))
  return problems
}
