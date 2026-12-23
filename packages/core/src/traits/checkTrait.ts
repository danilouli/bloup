import type { AnyTrait, CheckTrait, ContentEntry, IsIgnored, MaybePromise, Path, TraitMatch, TraitName } from "../contracts.ts"
import { traitContent } from "./traitContent.ts"
import type { TraitsMapMemory } from "./traitMemory.ts"

export const ignoredTrait = "__ignored__"

export type CheckTraitRun = CheckTrait & {
  // A cycle the consumer's code caught still ends the pass.
  failure(): Error | undefined
}

type Frame = { name: TraitName; path: string }

type Run = {
  root: string
  traits: ReadonlyMap<TraitName, AnyTrait>
  paths: ReadonlyMap<string, Path>
  scanned: readonly Path[]
  isIgnored: IsIgnored
  memory: TraitsMapMemory
  log: (line: string) => void
  inFlight: Map<string, Promise<TraitMatch | undefined>>
  failure?: Error
}

function stored(run: Run, name: TraitName, file: string): TraitMatch | undefined {
  return run.memory.get(file)?.get(name)
}

function store(run: Run, name: TraitName, file: string, match: TraitMatch): TraitMatch {
  const traits = run.memory.get(file) ?? new Map<TraitName, TraitMatch>()
  traits.set(name, match)
  run.memory.set(file, traits)
  return match
}

function cycleError(stack: readonly Frame[], name: TraitName, file: string): Error {
  const start = stack.findIndex((frame) => frame.name === name && frame.path === file)
  const frames = [...stack.slice(start), { name, path: file }]
  return new Error(`cycle: ${frames.map((frame) => `${frame.name} ${frame.path}`).join(" → ")}`)
}

function applicableTrait(run: Run, name: TraitName, file: string): { trait: AnyTrait; path: Path } | undefined {
  const trait = run.traits.get(name)
  const path = run.paths.get(file)
  if (trait === undefined || path === undefined || trait.target !== path.type) return undefined
  return { trait, path }
}

type AnyCheck = (input: { path: Path; content: ContentEntry[]; root: string; checkTrait: CheckTrait }) => MaybePromise<TraitMatch>

async function runCheck(run: Run, found: { trait: AnyTrait; path: Path }, stack: readonly Frame[]): Promise<TraitMatch> {
  const { trait, path } = found
  const nested: CheckTrait = (name, file) => checkOne(run, name, file, [...stack, { name: trait.name, path: path.path }])
  const content = traitContent(run.root, path, run.scanned)
  const match = await (trait.check as AnyCheck)({ path, content, root: run.root, checkTrait: nested })
  if (match[0] === false && match[2].length === 0) run.log(`no problems were reported for ${trait.name} at ${path.path}`)
  return store(run, trait.name, path.path, match)
}

async function ignoredHolds(run: Run, name: TraitName, file: string, stack: readonly Frame[]): Promise<boolean> {
  if (name === ignoredTrait) return false
  const match = await checkOne(run, ignoredTrait, file, [...stack, { name, path: file }])
  return match?.[0] === true
}

async function checkOne(run: Run, name: TraitName, file: string, stack: readonly Frame[]): Promise<TraitMatch | undefined> {
  if (run.failure !== undefined) throw run.failure
  const done = stored(run, name, file)
  if (done !== undefined) return done
  const source = run.isIgnored(file)
  if (source !== undefined) {
    const match = store(run, ignoredTrait, file, [false, { bloupignored: true }, [`this file is in ${source}`]])
    return name === ignoredTrait ? match : undefined
  }
  const found = applicableTrait(run, name, file)
  if (found === undefined || await ignoredHolds(run, name, file, stack)) return undefined
  if (stack.some((frame) => frame.name === name && frame.path === file)) {
    run.failure = cycleError(stack, name, file)
    throw run.failure
  }
  const key = `${name}\u0000${file}`
  const pending = run.inFlight.get(key) ?? runCheck(run, found, stack).finally(() => run.inFlight.delete(key))
  run.inFlight.set(key, pending)
  return pending
}

export function createCheckTrait(options: {
  root: string
  traits: readonly AnyTrait[]
  scanned: readonly Path[]
  isIgnored: IsIgnored
  memory: TraitsMapMemory
  log: (line: string) => void
}): CheckTraitRun {
  const run: Run = {
    ...options,
    traits: new Map(options.traits.map((trait) => [trait.name, trait])),
    paths: new Map(options.scanned.map((entry) => [entry.path, entry])),
    inFlight: new Map(),
  }
  const checkTrait: CheckTrait = (name, file) => checkOne(run, name, file, [])
  return Object.assign(checkTrait, { failure: () => run.failure })
}
