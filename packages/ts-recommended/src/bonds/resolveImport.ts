import { existsSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { workspaceDirs } from "../files.ts"

export const defaultAtomEntries: readonly string[] = ["main.ts", "main.vue", "schema.json"]

type ExportValue = string | { import?: string; default?: string; require?: string }

type Manifest = {
  name?: string
  exports?: string | Record<string, ExportValue>
}

type PackageRecord = { dir: string; exports: Manifest["exports"] }

export function resolveImport(root: string, fromFile: string, specifier: string): string | undefined {
  const absolute = specifier.startsWith(".")
    ? resolveRelative(root, fromFile, specifier)
    : resolvePackage(root, specifier)
  if (absolute === undefined) return undefined
  return projectRelative(root, absolute)
}

export function atomOfFile(root: string, file: string, entries: readonly string[] = defaultAtomEntries): string | undefined {
  const project = path.resolve(root)
  let dir = path.resolve(project, path.dirname(file))
  while (inside(project, dir)) {
    if (entries.some((name) => isFile(path.join(dir, name)))) return projectRelative(project, dir)
    if (dir === project) return undefined
    const parent = path.dirname(dir)
    if (parent === dir) return undefined
    dir = parent
  }
  return undefined
}

function resolveRelative(root: string, fromFile: string, specifier: string): string | undefined {
  const from = path.resolve(root, fromFile)
  return existingSource(path.resolve(path.dirname(from), specifier))
}

function resolvePackage(root: string, specifier: string): string | undefined {
  const parsed = packageSpecifier(specifier)
  if (parsed === undefined) return undefined
  const pkg = workspacePackage(root, parsed.name)
  if (pkg === undefined) return undefined
  const target = exportFile(pkg.exports, parsed.subpath)
  if (target === undefined) return undefined
  return existingSource(path.resolve(root, pkg.dir, target))
}

function packageSpecifier(specifier: string): { name: string; subpath: string } | undefined {
  const parts = specifier.split("/")
  if (specifier.startsWith("@")) {
    if (parts.length < 2 || parts[1] === "") return undefined
    return { name: `${parts[0]}/${parts[1]}`, subpath: subpathOf(parts.slice(2)) }
  }
  if (parts[0] === undefined || parts[0] === "") return undefined
  return { name: parts[0], subpath: subpathOf(parts.slice(1)) }
}

function subpathOf(rest: readonly string[]): string {
  return rest.length === 0 ? "." : `./${rest.join("/")}`
}

function workspacePackage(root: string, name: string): PackageRecord | undefined {
  for (const dir of workspaceDirs(root)) {
    const manifestPath = path.join(root, dir, "package.json")
    if (!isFile(manifestPath)) continue
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest
    if (manifest.name === name) return { dir, exports: manifest.exports }
  }
  return undefined
}

function exportFile(exports: Manifest["exports"], subpath: string): string | undefined {
  if (typeof exports === "string") return subpath === "." ? exports : undefined
  if (exports === undefined) return undefined
  return stringTarget(exports[subpath])
}

function stringTarget(value: ExportValue | undefined): string | undefined {
  if (typeof value === "string") return value
  if (value === undefined) return undefined
  const chosen = value.import ?? value.default ?? value.require
  return typeof chosen === "string" ? chosen : undefined
}

function existingSource(absolute: string): string | undefined {
  const candidates = [absolute, `${absolute}.ts`, `${absolute}.tsx`, path.join(absolute, "index.ts")]
  return candidates.find((candidate) => isFile(candidate))
}

function isFile(candidate: string): boolean {
  return existsSync(candidate) && statSync(candidate).isFile()
}

function inside(root: string, dir: string): boolean {
  const relative = path.relative(root, dir)
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))
}

function projectRelative(root: string, absolute: string): string | undefined {
  const relative = path.relative(path.resolve(root), absolute)
  if (relative.startsWith("..") || path.isAbsolute(relative)) return undefined
  return relative.split(path.sep).join("/")
}
