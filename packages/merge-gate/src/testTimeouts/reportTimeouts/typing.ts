export type TestFailEvent = {
  type: string
  data: {
    name: string
    file?: string
    nesting: number
    details?: { error?: { failureType?: string; message?: string; signal?: string | null } }
  }
}
