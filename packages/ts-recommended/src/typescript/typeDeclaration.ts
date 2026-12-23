import { existsSync } from "node:fs"
import path from "node:path"
import ts from "typescript"

export function typeDeclarationPath(root: string, type: ts.Type, checker: ts.TypeChecker): string | null {
  const symbol = resolveSymbol(type.aliasSymbol ?? type.getSymbol(), checker)
  return symbol === undefined ? null : symbolDeclarationPath(root, symbol)
}

export function typeDisplayName(checker: ts.TypeChecker, type: ts.Type): string {
  return checker.typeToString(type)
}

export function symbolDeclarationPath(root: string, symbol: ts.Symbol): string | null {
  const declared = symbol.valueDeclaration ?? symbol.declarations?.[0]
  if (declared === undefined) return null
  return projectRelative(root, declared.getSourceFile().fileName)
}

export function projectRelative(root: string, fileName: string): string | null {
  return relativeInside(root, fileName) ?? mirroredPackagesPath(root, fileName)
}

function relativeInside(root: string, fileName: string): string | null {
  const relative = path.relative(path.resolve(root), fileName)
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null
  return relative.split(path.sep).join("/")
}

// A parent checkout's workspace package still counts when this tree has the same path.
function mirroredPackagesPath(root: string, fileName: string): string | null {
  const normalized = fileName.split(path.sep).join("/")
  const at = normalized.lastIndexOf("/packages/")
  if (at === -1) return null
  const candidate = normalized.slice(at + 1)
  if (candidate.split("/").includes("..")) return null
  return existsSync(path.resolve(root, candidate)) ? candidate : null
}

export function resolveSymbol(symbol: ts.Symbol | undefined, checker: ts.TypeChecker): ts.Symbol | undefined {
  if (symbol === undefined) return undefined
  return (symbol.flags & ts.SymbolFlags.Alias) === 0 ? symbol : checker.getAliasedSymbol(symbol)
}
