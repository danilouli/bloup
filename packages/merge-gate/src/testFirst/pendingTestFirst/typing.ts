export type PendingTestFirstInput = {
  /** Repository root that holds `.lumpcode/lumps`. */
  root: string
  /** Ticket folders being validated, relative to the root. Their own tests are never skipped. */
  currentTickets: readonly string[]
}
