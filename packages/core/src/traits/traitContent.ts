import { readFileSync } from "node:fs"
import path from "node:path"
import type { ContentEntry, FilePath, FolderPath, Path, SourceFile } from "../contracts.ts"

const childrenIndex = new WeakMap<readonly Path[], Map<string, Path[]>>()

function parentOf(file: string): string {
  const slash = file.lastIndexOf("/")
  return slash === -1 ? "" : file.slice(0, slash)
}

function childrenOf(scanned: readonly Path[], folder: string): Path[] {
  let index = childrenIndex.get(scanned)
  if (index === undefined) {
    index = new Map()
    for (const entry of scanned) {
      const parent = parentOf(entry.path)
      const siblings = index.get(parent)
      if (siblings === undefined) index.set(parent, [entry])
      else siblings.push(entry)
    }
    childrenIndex.set(scanned, index)
  }
  return index.get(folder) ?? []
}

function sourceFile(root: string, file: FilePath): SourceFile {
  return { path: file, text: readFileSync(path.join(root, file.path), "utf8") }
}

export function traitContent(root: string, target: FilePath, scanned: readonly Path[]): [SourceFile]
export function traitContent(root: string, target: FolderPath, scanned: readonly Path[]): ContentEntry[]
export function traitContent(root: string, target: Path, scanned: readonly Path[]): ContentEntry[]
export function traitContent(root: string, target: Path, scanned: readonly Path[]): ContentEntry[] {
  if (target.type === "file") return [sourceFile(root, target)]
  return childrenOf(scanned, target.path).map((child) => (child.type === "file" ? sourceFile(root, child) : { path: child }))
}
