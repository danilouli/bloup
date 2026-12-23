import type { Bond } from "../bonds/typing.ts"
import type { ContentEntry } from "@bloupdev/core"
import type { AtomExecutionKind, ShapeData } from "./typing.ts"

export function baseName(filePath: string): string {
  const slash = filePath.lastIndexOf("/")
  return slash === -1 ? filePath : filePath.slice(slash + 1)
}

function allowedNames(input: {
  entry: string
  required: readonly string[]
  files: readonly string[]
  folders: readonly string[]
}): Set<string> {
  return new Set([input.entry, ...input.required, ...input.files, ...input.folders])
}

export function shapeData(input: {
  path: string
  content: readonly ContentEntry[]
  entry: string
  required: readonly string[]
  files: readonly string[]
  folders: readonly string[]
  executionKind: AtomExecutionKind
  bonds: readonly Bond[]
}): ShapeData {
  const files: string[] = []
  const folders: string[] = []
  const names: string[] = []
  for (const entry of input.content) {
    const name = baseName(entry.path.path)
    names.push(name)
    if (entry.path.type === "file") files.push(name)
    else folders.push(name)
  }
  const present = new Set(names)
  const allowed = allowedNames(input)
  const folder = input.path
  return {
    entry: folder.length === 0 ? input.entry : `${folder}/${input.entry}`,
    files,
    folders,
    missing: input.required.filter((name) => !present.has(name)),
    unexpected: names.filter((name) => !allowed.has(name)),
    executionKind: input.executionKind,
    bonds: [...input.bonds],
  }
}
