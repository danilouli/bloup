import { existsSync, readdirSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import type { WorkspaceTypeProgram } from "./typing.ts"

export function workspaceTypeProgram(root: string): WorkspaceTypeProgram | null {
  const configPath = ts.findConfigFile(root, ts.sys.fileExists, "tsconfig.json")
  if (configPath === undefined) return null
  const read = ts.readConfigFile(configPath, ts.sys.readFile)
  if (read.error !== undefined) return null
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root)
  const options: ts.CompilerOptions = {
    ...parsed.options,
    noEmit: true,
    allowImportingTsExtensions: true,
  }
  const program = ts.createProgram({ rootNames: parsed.fileNames, options })
  return { program, checker: program.getTypeChecker() }
}

export function toPosixRelative(root: string, absolute: string): string {
  return path.relative(root, absolute).split(path.sep).join("/")
}

function isSourceTs(name: string): boolean {
  return name.endsWith(".ts") && !name.endsWith(".d.ts") && !name.endsWith(".test.ts")
}

export function listTsFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      return entry.name === "node_modules" || entry.name.startsWith(".") ? [] : listTsFiles(full)
    }
    return isSourceTs(entry.name) ? [full] : []
  })
}

export function listChildDirs(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => path.join(dir, entry.name))
}

export function hasExportModifier(modifiers: readonly ts.ModifierLike[] | undefined): boolean {
  return modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) === true
}

export function sourceOf(
  loaded: WorkspaceTypeProgram,
  root: string,
  absolute: string,
): { source: ts.SourceFile; file: string } | null {
  const source = loaded.program.getSourceFile(absolute)
  if (source === undefined) return null
  return { source, file: toPosixRelative(root, absolute) }
}
