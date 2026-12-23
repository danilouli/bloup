import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"

export function isMissing(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
}

export function readOptional(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8")
  } catch (error) {
    if (isMissing(error)) return undefined
    throw error
  }
}

export function underFolder(file: string, folder: string): boolean {
  return file === folder || file.startsWith(`${folder}/`)
}

export function parentOf(file: string): string | undefined {
  const parts = file.split("/")
  if (parts.length < 2) return file === "" ? undefined : ""
  parts.pop()
  return parts.join("/")
}

// A "dir/*" pattern lists the folders inside dir; any other pattern is a folder itself.
export function expandWorkspace(root: string, pattern: string): string[] {
  if (!pattern.endsWith("/*")) return [pattern]
  const parent = pattern.slice(0, -2)
  const absolute = path.join(root, parent)
  if (!existsSync(absolute)) return []
  return readdirSync(absolute, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${parent}/${entry.name}`)
}

export function workspaceDirs(root: string): string[] {
  const text = readOptional(path.join(root, "package.json"))
  if (text === undefined) return []
  const workspaces = (JSON.parse(text) as { workspaces?: unknown }).workspaces
  return workspacePatterns(workspaces).flatMap((pattern) => expandWorkspace(root, pattern))
}

function workspacePatterns(workspaces: unknown): string[] {
  const listed = Array.isArray(workspaces) ? workspaces : packagesOf(workspaces)
  return listed.filter((pattern): pattern is string => typeof pattern === "string")
}

function packagesOf(workspaces: unknown): unknown[] {
  if (typeof workspaces !== "object" || workspaces === null || !("packages" in workspaces)) return []
  return Array.isArray(workspaces.packages) ? workspaces.packages : []
}
