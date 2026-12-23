import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import path from "node:path"

export type MutationProofEvent = {
  // Old proofs use the enumeration index. Sampled proofs use the sample rank;
  // the verifier and replay match mutants by mutantHash.
  index: number
  outcome: "killed" | "survived" | "discarded"
  mutantHash: string
  originalPass?: boolean
}

export type MutationAtomProof = {
  originalMainHash: string
  originalTestHash: string
  finalMainHash: string
  finalTestHash: string
  integrationTest: string | null
  originalIntegrationTestHash: string | null
  finalIntegrationTestHash: string | null
  restored: boolean
  originalPass: boolean
  exhausted: boolean
  // True when the events were judged from a sample rather than the full selection.
  sampled?: boolean
  events: MutationProofEvent[]
}

export type MutationProof = {
  version: 1
  atoms: Record<string, MutationAtomProof>
}

export function mutationScore(proof: MutationAtomProof): number | null {
  const killed = counted(proof, "killed")
  const judged = killed + counted(proof, "survived")
  if (judged === 0) return null
  return Math.round((killed * 1000) / judged) / 10
}

export function readMutationProof(ticketDir: string): MutationProof {
  const file = proofPath(ticketDir)
  if (!existsSync(file)) return { version: 1, atoms: {} }
  return JSON.parse(readFileSync(file, "utf8")) as MutationProof
}

export function writeMutationProof(ticketDir: string, proof: MutationProof): void {
  const file = proofPath(ticketDir)
  mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.tmp`
  writeFileSync(temporary, `${JSON.stringify(proof, null, 2)}\n`)
  renameSync(temporary, file)
}

function counted(proof: MutationAtomProof, outcome: MutationProofEvent["outcome"]): number {
  return proof.events.filter((event) => event.outcome === outcome).length
}

function proofPath(ticketDir: string): string {
  return path.join(path.resolve(ticketDir), "mutation-proof.json")
}
