export type SourceSpan = { file: string; start: number; end: number }

export type BondKind = "call" | "port-call" | "store-access" | "render" | "listen"

export type BondEndpoint = { from: string; to: string; at: SourceSpan }

export type CallBondInput = BondEndpoint

export type RenderBondInput = BondEndpoint

export type PortCallBondInput = BondEndpoint & { member: string }

export type StoreAccessBondInput = BondEndpoint & { member: string }

export type ListenBondInput = BondEndpoint & { event: string }

type BondBase = BondEndpoint & { id: string }

type EmptyMetadata = Record<string, never>

export type Bond =
  | (BondBase & { kind: "call"; metadata: EmptyMetadata })
  | (BondBase & { kind: "port-call"; metadata: { member: string } })
  | (BondBase & { kind: "store-access"; metadata: { member: string } })
  | (BondBase & { kind: "render"; metadata: EmptyMetadata })
  | (BondBase & { kind: "listen"; metadata: { event: string } })
