export type ChangeStatus = "A" | "M" | "D" | "R"

export type FileChange = {
  status: ChangeStatus
  path: string
  blob: string | null
  from?: string
  similarity?: number
  fromBlob?: string | null
}
