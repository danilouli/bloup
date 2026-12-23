import { existsSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import {
  hasExportModifier,
  listChildDirs,
  listTsFiles,
  sourceOf,
  workspaceTypeProgram,
  type WorkspaceTypeProgram,
} from "../workspaceTypeProgram/index.ts"

function exportedFunctions(source: ts.SourceFile): ts.FunctionDeclaration[] {
  return source.statements.filter((stmt): stmt is ts.FunctionDeclaration =>
    ts.isFunctionDeclaration(stmt)
    && stmt.name !== undefined
    && hasExportModifier(stmt.modifiers))
}

function namedImportsOf(stmt: ts.ImportDeclaration): ts.NamedImports | null {
  const named = stmt.importClause?.namedBindings
  return named !== undefined && ts.isNamedImports(named) ? named : null
}

function moduleText(stmt: ts.ImportDeclaration): string | null {
  return ts.isStringLiteral(stmt.moduleSpecifier) ? stmt.moduleSpecifier.text : null
}

function importBindsType(stmt: ts.ImportDeclaration, typeName: string): boolean {
  const named = namedImportsOf(stmt)
  if (named === null || stmt.importClause === undefined) return false
  const typeOnly = stmt.importClause.isTypeOnly === true
  return named.elements.some((element) =>
    (typeOnly || element.isTypeOnly) && element.name.text === typeName)
}

function typeImportModule(source: ts.SourceFile, typeName: string): string | null {
  for (const stmt of source.statements) {
    if (!ts.isImportDeclaration(stmt) || !importBindsType(stmt, typeName)) continue
    return moduleText(stmt)
  }
  return null
}

function allowedSatisfiesModule(module: string): boolean {
  return module === "@bloup/core-domain" || module.startsWith("@bloup/driver-")
}

function findSatisfies(node: ts.Node): ts.SatisfiesExpression | undefined {
  if (ts.isSatisfiesExpression(node)) return node
  return ts.forEachChild(node, findSatisfies)
}

function typeRefName(typeNode: ts.TypeNode | undefined): string | null {
  if (typeNode === undefined || !ts.isTypeReferenceNode(typeNode)) return null
  return ts.isIdentifier(typeNode.typeName) ? typeNode.typeName.text : null
}

function satisfiesTypeName(fn: ts.FunctionDeclaration): string | null {
  if (fn.body === undefined) return null
  return typeRefName(findSatisfies(fn.body)?.type)
}

function missingSatisfies(file: string, name: string): string {
  return `${file}: ${name} satisfies no core/domain port or driver contract`
}

function factoryOk(source: ts.SourceFile, typeName: string): boolean {
  const module = typeImportModule(source, typeName)
  return module !== null && allowedSatisfiesModule(module)
}

function factoryProblems(source: ts.SourceFile, file: string, fn: ts.FunctionDeclaration): string[] {
  const name = fn.name?.text
  if (name === undefined) return []
  const typeName = satisfiesTypeName(fn)
  if (typeName === null || !factoryOk(source, typeName)) return [missingSatisfies(file, name)]
  return []
}

function fileProblems(loaded: WorkspaceTypeProgram, root: string, absolute: string): string[] {
  const located = sourceOf(loaded, root, absolute)
  if (located === null) return []
  return exportedFunctions(located.source).flatMap((fn) =>
    factoryProblems(located.source, located.file, fn))
}

export function implementationSatisfiesProblems(root: string): string[] {
  const injectablesDir = path.join(root, "packages", "injectables")
  if (!existsSync(injectablesDir)) return []
  const loaded = workspaceTypeProgram(root)
  if (loaded === null) return []
  return listChildDirs(injectablesDir).flatMap((pkg) =>
    listTsFiles(path.join(pkg, "src")).flatMap((absolute) => fileProblems(loaded, root, absolute)))
}
