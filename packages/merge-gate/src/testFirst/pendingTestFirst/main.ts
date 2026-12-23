import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import type { TestFirstEvidence } from "../testFirstEvidence/index.ts"
import type { PendingTestFirstInput } from "./typing.ts"

const evidenceFile = "test-first.json"

function evidenceDirs(root: string): string[] {
  const lumps = path.join(root, ".lumpcode", "lumps")
  if (!existsSync(lumps)) return []
  return readdirSync(lumps, { recursive: true, encoding: "utf8" })
    .filter((entry) => path.basename(entry) === evidenceFile)
    .map((entry) => path.join(".lumpcode", "lumps", path.dirname(entry)))
}

function isCompleted(root: string, ticketDir: string): boolean {
  const desc = path.join(root, ticketDir, "desc.yml")
  return existsSync(desc) && /^completedAt:\s*\S/m.test(readFileSync(desc, "utf8"))
}

function failingFiles(root: string, ticketDir: string): string[] {
  const evidence = JSON.parse(readFileSync(path.join(root, ticketDir, evidenceFile), "utf8")) as TestFirstEvidence
  return Object.entries(evidence.files)
    .filter(([, entry]) => entry.kind === "behavior" || entry.kind === "planned-code")
    .map(([file]) => path.normalize(file))
}

// Test-first tests of a ticket whose implementation has not landed yet fail on purpose. Another
// ticket's validation skips them, so sibling tickets on one shared branch do not fail each other.
export function pendingTestFirstFiles(input: PendingTestFirstInput): string[] {
  const current = new Set(input.currentTickets.map((ticket) => path.normalize(ticket)))
  const dirs = evidenceDirs(input.root)
  const own = new Set(dirs.filter((dir) => current.has(dir)).flatMap((dir) => failingFiles(input.root, dir)))
  const pending = dirs
    .filter((dir) => !current.has(dir) && !isCompleted(input.root, dir))
    .flatMap((dir) => failingFiles(input.root, dir))
    .filter((file) => !own.has(file))
  return [...new Set(pending)].sort()
}
