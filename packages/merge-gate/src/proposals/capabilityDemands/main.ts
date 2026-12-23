import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import type { FileChange } from "../../changes/index.ts"
import type { DemandSection } from "./typing.ts"

export const demandsFile = "CAPABILITIES_DEMANDS.md"

export const demandSections: readonly DemandSection[] = ["Why", "What changes", "Secrets"]

function sectionBodies(markdown: string): Map<string, string> {
  const bodies = new Map<string, string>()
  const parts = markdown.split(/^## +(.+?)\s*$/m)
  for (let index = 1; index + 1 < parts.length; index += 2) {
    bodies.set((parts[index] as string).toLowerCase(), (parts[index + 1] as string).trim())
  }
  return bodies
}

export function demandSectionProblems(markdown: string, file: string = demandsFile): string[] {
  const bodies = sectionBodies(markdown)
  return demandSections
    .filter((section) => (bodies.get(section.toLowerCase()) ?? "") === "")
    .map((section) => `${file}: the "## ${section}" section is missing or empty`)
}

export function capabilityDemandProblems(changes: readonly FileChange[], ticketDirs: readonly string[], root: string = process.cwd()): string[] {
  if (!changes.some((change) => change.path.startsWith("packages/capabilities/"))) return []
  const found = ticketDirs.map((dir) => path.join(dir, demandsFile)).filter((file) => existsSync(path.resolve(root, file)))
  if (found.length === 0) {
    return [`This change touches packages/capabilities/: add ${demandsFile} to the ticket folder with ${demandSections.map((section) => `"## ${section}"`).join(", ")}`]
  }
  return found.flatMap((file) => demandSectionProblems(readFileSync(path.resolve(root, file), "utf8"), file))
}
