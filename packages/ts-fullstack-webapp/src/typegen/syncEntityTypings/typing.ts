export type SyncEntityTypingsInput = {
  domainsRoot: string
  check: boolean
}

export type SyncEntityTypingsResult = {
  checked: number
  stale: string[]
  written: string[]
}
