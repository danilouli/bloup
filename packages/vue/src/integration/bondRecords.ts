import { appendFileSync, mkdirSync } from "node:fs"
import path from "node:path"
import { readOptional, type Bond } from "@bloupdev/ts-recommended"

export type BondRecord =
  | { kind: "mount"; parent: string; child: string }
  | { kind: "emit"; parent: string; child: string; event: string; payload: unknown }

export function readBondRecords(file: string): BondRecord[] {
  const text = readOptional(file)
  if (text === undefined) return []
  return text.split("\n").flatMap(parseLine)
}

function parseLine(line: string): BondRecord[] {
  const trimmed = line.trim()
  if (trimmed === "") return []
  const value = parseJson(trimmed)
  const record = value === undefined ? undefined : asRecord(value)
  return record === undefined ? [] : [record]
}

function parseJson(line: string): unknown {
  try {
    return JSON.parse(line) as unknown
  } catch {
    return undefined
  }
}

function asRecord(value: unknown): BondRecord | undefined {
  if (!isObject(value)) return undefined
  if (value.kind === "mount") return mountRecord(value)
  if (value.kind === "emit") return emitRecord(value)
  return undefined
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function mountRecord(value: Record<string, unknown>): BondRecord | undefined {
  const parent = text(value.parent)
  const child = text(value.child)
  if (parent === undefined || child === undefined) return undefined
  return { kind: "mount", parent, child }
}

function emitRecord(value: Record<string, unknown>): BondRecord | undefined {
  const parent = text(value.parent)
  const child = text(value.child)
  const event = text(value.event)
  if (parent === undefined || child === undefined || event === undefined) return undefined
  return { kind: "emit", parent, child, event, payload: value.payload }
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}

// An app's test setup installs installVueBondRecorder once with
// fileBondRecorder(process.env.BLOUP_BOND_RECORD) when that variable is set.
export function fileBondRecorder(file: string): (entry: BondRecord) => void {
  return (entry) => {
    mkdirSync(path.dirname(file), { recursive: true })
    appendFileSync(file, `${JSON.stringify(entry)}\n`)
  }
}

export function renderAndListenProblems(input: {
  domain: string
  bonds: readonly Bond[]
  records: readonly BondRecord[]
}): string[] {
  const problems: string[] = []
  for (const bond of input.bonds) {
    const problem = problemFor(input.domain, bond, input.records)
    if (problem !== undefined) problems.push(problem)
  }
  problems.sort()
  return problems
}

function problemFor(domain: string, bond: Bond, records: readonly BondRecord[]): string | undefined {
  if (bond.kind === "render") return renderMiss(domain, bond, records)
  if (bond.kind === "listen") return listenMiss(domain, bond, records)
  return undefined
}

function renderMiss(domain: string, bond: Bond, records: readonly BondRecord[]): string | undefined {
  if (records.some((record) => record.kind === "mount" && paired(record, bond))) return undefined
  return `${domain}: render bond ${bond.from} -> ${bond.to} did not run`
}

function listenMiss(domain: string, bond: Extract<Bond, { kind: "listen" }>, records: readonly BondRecord[]): string | undefined {
  const found = records.some((record) => heard(record, bond))
  if (found) return undefined
  return `${domain}: listen bond ${bond.from} -> ${bond.to} (${bond.metadata.event}) did not run`
}

function heard(record: BondRecord, bond: Extract<Bond, { kind: "listen" }>): boolean {
  return record.kind === "emit" && paired(record, bond) && record.event === bond.metadata.event
}

function paired(record: BondRecord, bond: Bond): boolean {
  return sameEndpoint(record.parent, bond.from) && sameEndpoint(record.child, bond.to)
}

// The harness stores Vue's __file. For an atom that file is `<atom>/main.vue`.
function sameEndpoint(record: string, endpoint: string): boolean {
  return componentAtom(record) === componentAtom(endpoint)
}

function componentAtom(value: string): string {
  const file = "/main.vue"
  return value.endsWith(file) ? value.slice(0, -file.length) : value
}
