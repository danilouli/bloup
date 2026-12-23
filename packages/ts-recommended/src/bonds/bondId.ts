import { createHash } from "node:crypto"
import type {
  Bond,
  BondEndpoint,
  BondKind,
  ListenBondInput,
  PortCallBondInput,
  SourceSpan,
  StoreAccessBondInput,
} from "./typing.ts"

type BondMetadata = Record<string, never> | { member: string } | { event: string }

const empty: Record<string, never> = {}

export function bondId(input: {
  from: string
  kind: BondKind
  to: string
  at: SourceSpan
  metadata: BondMetadata
}): string {
  const parts = [input.from, input.kind, input.to, input.at.file, input.at.start, input.at.end, identityExtra(input.metadata)]
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex")
}

export function callBond(input: BondEndpoint): Extract<Bond, { kind: "call" }> {
  return finish("call", input, empty)
}

export function renderBond(input: BondEndpoint): Extract<Bond, { kind: "render" }> {
  return finish("render", input, empty)
}

export function portCallBond(input: PortCallBondInput): Extract<Bond, { kind: "port-call" }> {
  return finish("port-call", endpointOf(input), { member: input.member })
}

export function storeAccessBond(input: StoreAccessBondInput): Extract<Bond, { kind: "store-access" }> {
  return finish("store-access", endpointOf(input), { member: input.member })
}

export function listenBond(input: ListenBondInput): Extract<Bond, { kind: "listen" }> {
  return finish("listen", endpointOf(input), { event: input.event })
}

function endpointOf(input: BondEndpoint): BondEndpoint {
  return { from: input.from, to: input.to, at: input.at }
}

function identityExtra(metadata: BondMetadata): string {
  if ("member" in metadata) return metadata.member
  if ("event" in metadata) return metadata.event
  return ""
}

function finish<K extends BondKind, M extends BondMetadata>(
  kind: K,
  endpoint: BondEndpoint,
  metadata: M,
): BondEndpoint & { id: string; kind: K; metadata: M } {
  return { id: bondId({ ...endpoint, kind, metadata }), kind, ...endpoint, metadata }
}
