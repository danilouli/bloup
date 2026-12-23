import { readdirSync } from "node:fs"
import path from "node:path"
import type { IsIgnored, Path } from "../contracts.ts"

function join(dir: string, name: string): string {
  return dir === "" ? name : `${dir}/${name}`
}

function byPath(a: Path, b: Path): number {
  if (a.path === b.path) return 0
  return a.path < b.path ? -1 : 1
}

export function scanTree(root: string, isIgnored: IsIgnored): Path[] {
  const paths: Path[] = []
  const visit = (dir: string): void => {
    for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const file = join(dir, entry.name)
      if (isIgnored(file) !== undefined) continue
      if (entry.isDirectory()) {
        paths.push({ path: file, type: "folder" })
        visit(file)
      } else if (entry.isFile()) {
        paths.push({ path: file, type: "file" })
      }
    }
  }
  visit("")
  return paths.sort(byPath)
}
