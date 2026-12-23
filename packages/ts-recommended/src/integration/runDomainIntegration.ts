import { pathToFileURL } from "node:url"
import type { Json, TraitsMapMemory } from "@bloupdev/core"
import type { Bond } from "../bonds/typing.ts"
import type { TsRecommendedConfig } from "../config.ts"
import { traitList, traitsIndex } from "../quality/selectAtoms.ts"
import { readTraitMemory } from "../quality/traitMemory.ts"
import type { AtomExecutionKind } from "../traits/typing.ts"
import type { TestCommand, TsTrait } from "../typing.ts"
import type { IntegrationAtom } from "./runIntegration.ts"
import { runIntegrationAtomsAndBonds } from "./runIntegration.ts"
import { runIntegrationWiring } from "./runIntegrationWiring.ts"
import { selectChangedDomains, selectIntegrationDomains } from "./selectDomains.ts"

const missingCache = "traits cache not found: run bloup check traits"
const bondKinds: ReadonlySet<string> = new Set(["call", "port-call", "store-access", "render", "listen"])

export type DomainIntegrationCheckInput = {
  root: string
  domain: string
  test: TestCommand
  bonds: readonly Bond[]
  atoms: readonly IntegrationAtom[]
  timeoutMs: number
}

export type DomainIntegrationCheck = (input: DomainIntegrationCheckInput) => { ok: boolean; problems: string[] }

type DomainRun = {
  root: string
  ticketDir: string
  domain: string
  config: TsRecommendedConfig
  timeoutMs: number
  log: (line: string) => void
  extraChecks?: readonly DomainIntegrationCheck[]
  compileWiring?: (source: string, file?: string) => boolean
}

type CommandRun = Omit<DomainRun, "domain"> & { domain?: string; base?: string }

type DomainBody = { atoms: string[]; bonds: Bond[] }

type Shape = { entry: string; executionKind: AtomExecutionKind }

export async function runDomainIntegration(input: DomainRun): Promise<number> {
  const ready = await readyDomain(input)
  if (ready === undefined) return 1
  const problems = collected(input, ready)
  for (const problem of problems) input.log(problem)
  return problems.length === 0 ? 0 : 1
}

export async function runIntegrationCommand(input: CommandRun): Promise<number> {
  const memory = loadMemory(input.root, input.log)
  if (memory === undefined) return 1
  let failed = false
  for (const domain of domainsFor(input, memory)) {
    const code = await runDomainIntegration({ ...input, domain })
    if (code !== 0) failed = true
  }
  return failed ? 1 : 0
}

function collected(input: DomainRun, ready: Ready): string[] {
  const shared = { root: input.root, domain: input.domain, test: ready.test, timeoutMs: input.timeoutMs }
  const extra = (input.extraChecks ?? []).flatMap((check) =>
    check({ ...shared, bonds: ready.bonds, atoms: ready.atoms }).problems,
  )
  return [
    ...runIntegrationAtomsAndBonds({ ...shared, atoms: ready.atoms }).problems,
    ...extra,
    ...runIntegrationWiring({
      ...shared,
      ticketDir: input.ticketDir,
      bonds: ready.bonds,
      sampleSize: input.config.mutation.samplePerIntegrationTest,
      minScore: input.config.mutation.minScore,
      compile: input.compileWiring,
    }).problems,
  ]
}

type Ready = { test: TestCommand; atoms: IntegrationAtom[]; bonds: Bond[] }

async function readyDomain(input: DomainRun): Promise<Ready | undefined> {
  const memory = loadMemory(input.root, input.log)
  if (memory === undefined) return undefined
  const data = heldData(memory, input.domain)
  if (data === undefined) return logged(input, `${input.domain}: domain trait does not hold`)
  const body = asDomain(data)
  if (body === undefined) return logged(input, `${input.domain}: domain data is invalid`)
  const test = await domainTest(input.root)
  if (test === undefined) return logged(input, `${input.domain}: domain trait has no test command`)
  return { test, atoms: integrationAtoms(memory, body), bonds: body.bonds }
}

function logged(input: DomainRun, problem: string): undefined {
  input.log(problem)
  return undefined
}

async function domainTest(root: string): Promise<TestCommand | undefined> {
  const loaded = (await import(pathToFileURL(traitsIndex(root)).href)) as { default?: unknown }
  return traitList(loaded.default).find((trait: TsTrait) => trait.name === "domain")?.test
}

function integrationAtoms(memory: TraitsMapMemory, body: DomainBody): IntegrationAtom[] {
  const atoms: IntegrationAtom[] = []
  for (const atom of body.atoms) {
    const shape = shapeAt(memory, atom)
    if (shape === undefined) continue
    atoms.push({
      path: atom,
      entry: shape.entry,
      executionKind: shape.executionKind,
      bonds: body.bonds.filter((bond) => bond.from === atom),
    })
  }
  return atoms
}

function shapeAt(memory: TraitsMapMemory, atom: string): Shape | undefined {
  const stored = memory.get(atom)
  if (stored === undefined) return undefined
  for (const match of stored.values()) {
    if (match[0] !== true) continue
    const shape = asShape(match[1])
    if (shape !== undefined) return shape
  }
  return undefined
}

function heldData(memory: TraitsMapMemory, domain: string): Json | undefined {
  const match = memory.get(domain)?.get("domain")
  if (match?.[0] !== true) return undefined
  return match[1]
}

function asDomain(data: Json): DomainBody | undefined {
  const record = asRecord(data)
  if (record === undefined || !stringList(record.atoms) || !bondList(record.bonds)) return undefined
  return { atoms: record.atoms, bonds: record.bonds }
}

function asShape(data: Json): Shape | undefined {
  const record = asRecord(data)
  if (record === undefined || typeof record.entry !== "string" || !isExecutionKind(record.executionKind)) return undefined
  return { entry: record.entry, executionKind: record.executionKind }
}

function bondList(value: unknown): value is Bond[] {
  return Array.isArray(value) && value.every(isBond)
}

function isBond(value: unknown): value is Bond {
  const bond = asRecord(value)
  if (bond === undefined || !knownKind(bond.kind) || !namedEnds(bond)) return false
  return isSpan(bond.at) && metadataFits(bond.kind, bond.metadata)
}

function namedEnds(bond: Record<string, unknown>): boolean {
  return typeof bond.from === "string" && typeof bond.to === "string"
}

function knownKind(value: unknown): value is Bond["kind"] {
  return typeof value === "string" && bondKinds.has(value)
}

function isSpan(value: unknown): boolean {
  const span = asRecord(value)
  if (span === undefined || typeof span.file !== "string") return false
  return typeof span.start === "number" && typeof span.end === "number"
}

function metadataFits(kind: Bond["kind"], metadata: unknown): boolean {
  const data = asRecord(metadata)
  if (data === undefined) return false
  if (kind === "listen") return typeof data.event === "string"
  if (kind === "port-call" || kind === "store-access") return typeof data.member === "string"
  return true
}

function isExecutionKind(value: unknown): value is AtomExecutionKind {
  return value === "logic" || value === "data" || value === "none"
}

function stringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item): item is string => typeof item === "string")
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}

function loadMemory(root: string, log: (line: string) => void): TraitsMapMemory | undefined {
  try {
    return readTraitMemory(root)
  } catch (error) {
    if (!(error instanceof Error) || error.message !== missingCache) throw error
    log(missingCache)
    return undefined
  }
}

function domainsFor(input: CommandRun, memory: TraitsMapMemory): string[] {
  if (input.domain !== undefined) return [input.domain]
  if (input.base !== undefined) return selectChangedDomains({ root: input.root, base: input.base, memory })
  return selectIntegrationDomains(input.root, memory)
}
