import { git } from "../git/index.ts"
import type { ChangeStatus, FileChange } from "./typing.ts"

const emptyBlob = /^0+$/

export function status(letter: string): ChangeStatus {
  if (letter === "A" || letter === "D") return letter
  if (letter.startsWith("R")) return "R"
  return "M"
}

export function blobOrNull(raw: string): string | null {
  return emptyBlob.test(raw) ? null : raw
}

export function contentChanged(change: FileChange): boolean {
  return change.status !== "R" || change.blob !== change.fromBlob
}

export function blobs(meta: string): { fromBlob: string | null; blob: string | null; letter: string } {
  const parts = meta.split(" ")
  return {
    fromBlob: blobOrNull(parts[2] ?? ""),
    blob: blobOrNull(parts[3] ?? ""),
    letter: parts[4] ?? "M",
  }
}

function record(meta: string, file: string): FileChange {
  const { blob, letter } = blobs(meta)
  return { status: status(letter), path: file, blob }
}

function renameRecord(meta: string, from: string, to: string): FileChange {
  const { fromBlob, blob, letter } = blobs(meta)
  return {
    status: "R",
    path: to,
    from,
    similarity: Number(letter.slice(1)),
    blob,
    fromBlob,
  }
}

function renameStep(meta: string, fields: readonly string[], index: number): { change: FileChange; next: number } {
  return {
    change: renameRecord(meta, fields[index + 1] ?? "", fields[index + 2] ?? ""),
    next: index + 3,
  }
}

function plainStep(meta: string, fields: readonly string[], index: number): { change: FileChange; next: number } {
  return { change: record(meta, fields[index + 1] ?? ""), next: index + 2 }
}

export function nextChange(fields: readonly string[], index: number): { change: FileChange; next: number } {
  const meta = fields[index] ?? ""
  const letter = meta.split(" ")[4] ?? "M"
  return letter.startsWith("R") ? renameStep(meta, fields, index) : plainStep(meta, fields, index)
}

export function parseRawDiff(raw: string): FileChange[] {
  const fields = raw.split("\0").filter((field) => field !== "")
  const changes: FileChange[] = []
  for (let index = 0; index < fields.length; ) {
    const step = nextChange(fields, index)
    changes.push(step.change)
    index = step.next
  }
  return changes
}

function worktreeBlob(change: FileChange, cwd: string): FileChange {
  if (change.status === "D" || change.blob !== null) return change
  return { ...change, blob: git(["hash-object", "--", change.path], cwd).trim() }
}

function untracked(cwd: string): FileChange[] {
  return git(["ls-files", "--others", "--exclude-standard", "-z"], cwd)
    .split("\0")
    .filter((file) => file !== "")
    .map((file) => ({ status: "A" as const, path: file, blob: null }))
}

export function readChanges(base: string, head?: string, cwd: string = process.cwd()): FileChange[] {
  const range = head === undefined ? [base] : [base, head]
  const tracked = parseRawDiff(git(["diff", "--raw", "--no-abbrev", "-M", "-z", ...range, "--"], cwd))
  if (head !== undefined) return tracked
  return [...tracked, ...untracked(cwd)].map((change) => worktreeBlob(change, cwd))
}
