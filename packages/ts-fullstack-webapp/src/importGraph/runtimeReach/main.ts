import { underFolder } from "@bloupdev/ts-recommended"
import type { ImportGraph } from "../buildImportGraph/typing.ts"

function isLockedFile(file: string, lockedPackageDirs: readonly string[]): boolean {
  return lockedPackageDirs.some((dir) => underFolder(file, dir))
}

function seedLocked(graph: ImportGraph, lockedPackageDirs: readonly string[]): string[] {
  return graph.sourceFiles().filter((file) => isLockedFile(file, lockedPackageDirs))
}

function visit(graph: ImportGraph, file: string, reached: Set<string>): void {
  if (reached.has(file)) return
  reached.add(file)
  for (const atom of graph.usedAtoms(file)) visit(graph, atom, reached)
}

export function runtimeReach(graph: ImportGraph, lockedPackageDirs: readonly string[]): Set<string> {
  const reached = new Set<string>()
  for (const file of seedLocked(graph, lockedPackageDirs)) visit(graph, file, reached)
  return reached
}
