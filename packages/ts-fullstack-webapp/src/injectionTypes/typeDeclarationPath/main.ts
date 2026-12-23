import ts from "typescript"
import { toPosixRelative } from "../workspaceTypeProgram/index.ts"

function namedTypeSymbol(type: ts.Type): ts.Symbol | undefined {
  if (type.aliasSymbol !== undefined) return type.aliasSymbol
  const symbol = type.getSymbol()
  if (symbol === undefined) return undefined
  if ((symbol.flags & ts.SymbolFlags.TypeLiteral) !== 0) return undefined
  return symbol
}

export function typeDeclarationPath(root: string, type: ts.Type): string | null {
  const declaration = namedTypeSymbol(type)?.declarations?.[0]
  if (declaration === undefined) return null
  const relative = toPosixRelative(root, declaration.getSourceFile().fileName)
  if (!relative.startsWith("packages/")) return null
  return relative
}

export function typeDisplayName(checker: ts.TypeChecker, type: ts.Type): string {
  const symbol = namedTypeSymbol(type)
  return symbol !== undefined ? symbol.getName() : checker.typeToString(type)
}
