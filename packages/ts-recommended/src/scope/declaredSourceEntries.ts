import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { workspaceDirs } from "../files.ts"

type Manifest = { exports?: unknown; bin?: unknown }

function readManifest(file: string): Manifest {
  return JSON.parse(readFileSync(file, "utf8")) as Manifest
}

function collectTargets(value: unknown, found: string[]): void {
  if (typeof value === "string") {
    if (value.startsWith("./")) found.push(value.slice(2))
    return
  }
  if (typeof value !== "object" || value === null) return
  for (const child of Object.values(value)) collectTargets(child, found)
}

function srcTargets(manifest: Manifest): string[] {
  const found: string[] = []
  collectTargets(manifest.exports, found)
  collectTargets(manifest.bin, found)
  return found.filter((entry) => entry.startsWith("src/"))
}

function withMain(root: string, dir: string, targets: string[]): string[] {
  if (!existsSync(path.join(root, dir, "src", "main.ts"))) return targets
  return [...targets, "src/main.ts"]
}

function packageEntries(root: string, dir: string): string[] {
  const manifestPath = path.join(root, dir, "package.json")
  if (!existsSync(manifestPath)) return []
  return withMain(root, dir, srcTargets(readManifest(manifestPath))).map((entry) => `${dir}/${entry}`)
}

export function declaredSourceEntries(root: string): string[] {
  const entries = workspaceDirs(root).flatMap((dir) => packageEntries(root, dir))
  return [...new Set(entries)].sort()
}
