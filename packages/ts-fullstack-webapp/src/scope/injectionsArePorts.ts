import { existsSync, readdirSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import type { ScopeCheck } from "@bloupdev/core"
import { cachedProgram } from "@bloupdev/ts-recommended"

const usageDefault = ["packages/core/usages"]
const allowedDefault = ["packages/core/domain", "packages/core/extensions"]

type Target = {
  root: string
  file: string
  name: string
  allowed: readonly string[]
}

export function injectionsArePorts(options?: {
  usageFolders?: readonly string[]
  allowedFolders?: readonly string[]
}): ScopeCheck {
  const usageFolders = normalizeFolders(options?.usageFolders, usageDefault)
  const allowedFolders = normalizeFolders(options?.allowedFolders, allowedDefault)
  return ({ root }) => {
    const project = path.resolve(root)
    const program = cachedProgram(project)
    if (program === undefined) return [true]
    const lines = usageFolders.flatMap((folder) => problemsInFolder(program, project, folder, allowedFolders))
    lines.sort()
    return lines.length === 0 ? [true] : [false, lines]
  }
}

function normalizeFolders(given: readonly string[] | undefined, fallback: readonly string[]): string[] {
  return (given ?? fallback).map((folder) => folder.endsWith("/") ? folder.slice(0, -1) : folder)
}


function problemsInFolder(program: ts.Program, root: string, folder: string, allowed: readonly string[]): string[] {
  return typescriptFiles(path.join(root, folder)).flatMap((absolute) => fileProblems(program, root, absolute, allowed))
}

function typescriptFiles(start: string): string[] {
  if (!existsSync(start)) return []
  const pending = [start]
  const files: string[] = []
  while (pending.length > 0) {
    const dir = pending.pop()
    if (dir === undefined) continue
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && !entry.name.startsWith(".")) pending.push(full)
        continue
      }
      if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) files.push(full)
    }
  }
  return files
}

function fileProblems(program: ts.Program, root: string, absolute: string, allowed: readonly string[]): string[] {
  const source = sourceInProgram(program, root, absolute)
  if (source === undefined) return []
  const checker = program.getTypeChecker()
  const file = posixRelative(root, absolute)
  return exportedMakeFunctions(checker, source).flatMap((fn) => functionProblems(checker, { root, file, name: fn.name, allowed }, fn.node, fn.type))
}

function sourceInProgram(program: ts.Program, root: string, absolute: string): ts.SourceFile | undefined {
  const resolved = path.resolve(absolute)
  const direct = program.getSourceFile(resolved) ?? program.getSourceFile(absolute)
  if (direct !== undefined) return direct
  const relative = posixRelative(root, resolved)
  return program.getSourceFiles().find((source) => posixRelative(root, source.fileName) === relative)
}

type MakeFunction = { name: string; node: ts.SignatureDeclaration; type: ts.Type }

function exportedMakeFunctions(checker: ts.TypeChecker, source: ts.SourceFile): MakeFunction[] {
  const found: MakeFunction[] = []
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement)) {
      const name = statement.name?.text
      if (name !== undefined && name.startsWith("make") && isExported(statement)) {
        found.push({ name, node: statement, type: checker.getTypeAtLocation(statement) })
      }
      continue
    }
    if (!ts.isVariableStatement(statement) || !isExported(statement)) continue
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.name.text.startsWith("make")) continue
      const initializer = declaration.initializer
      if (initializer === undefined) continue
      if (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer)) {
        const type = declaration.type === undefined
          ? checker.getTypeAtLocation(initializer)
          : checker.getTypeFromTypeNode(declaration.type)
        found.push({ name: declaration.name.text, node: initializer, type })
      }
    }
  }
  return found
}

function isExported(node: ts.Node): boolean {
  return ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) === true
}

function functionProblems(checker: ts.TypeChecker, target: Target, fn: ts.SignatureDeclaration, type: ts.Type): string[] {
  const shape = objectParameter(checker, fn, type)
  if (shape === "none") return [`${target.file}: ${target.name} takes no object parameter`]
  if (shape === "bad") return [`${target.file}: ${target.name} takes a non-object parameter`]
  return shape.flatMap((property) => propertyProblem(checker, target, property, fn))
}

function objectParameter(checker: ts.TypeChecker, fn: ts.SignatureDeclaration, type: ts.Type): "none" | "bad" | readonly ts.Symbol[] {
  const signature = type.getCallSignatures()[0]
  if (signature === undefined) return "bad"
  if (signature.parameters.length === 0) return "none"
  if (signature.parameters.length !== 1) return "bad"
  const parameter = signature.parameters[0]
  if (parameter === undefined) return "bad"
  const parameterType = checker.getTypeOfSymbolAtLocation(parameter, fn)
  if ((parameterType.flags & ts.TypeFlags.Object) === 0) return "bad"
  const properties = parameterType.getProperties()
  return properties.length === 0 ? "bad" : properties
}

function propertyProblem(checker: ts.TypeChecker, target: Target, property: ts.Symbol, owner: ts.Node): string[] {
  const type = checker.getTypeOfSymbolAtLocation(property, property.valueDeclaration ?? owner)
  const declared = declarationPath(target.root, type)
  if (declared !== null && !declared.startsWith("packages/")) return []
  if (declared !== null && folderAllowed(declared, target.allowed)) return []
  if (declared === null && !inlineObject(type)) return []
  const where = declared ?? "an unnamed type"
  const shown = typeLabel(checker, type)
  return [`${target.file}: ${target.name} injects ${property.getName()}: ${shown} declared in ${where}, not in ${allowedLabel(target.allowed)}`]
}

function declarationPath(root: string, type: ts.Type): string | null {
  const symbol = type.aliasSymbol ?? namedSymbol(type)
  const node = symbol?.valueDeclaration ?? symbol?.declarations?.[0]
  if (node === undefined) return null
  return projectFile(root, node.getSourceFile().fileName)
}

function namedSymbol(type: ts.Type): ts.Symbol | undefined {
  const symbol = type.getSymbol()
  if (symbol === undefined || (symbol.flags & ts.SymbolFlags.TypeLiteral) !== 0) return undefined
  return symbol
}

function inlineObject(type: ts.Type): boolean {
  const symbol = type.getSymbol()
  if (symbol === undefined || (symbol.flags & ts.SymbolFlags.TypeLiteral) === 0) return false
  return type.getCallSignatures().length === 0 && type.getProperties().length > 0
}

function projectFile(root: string, fileName: string): string | null {
  const relative = posixRelative(root, fileName)
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null
  return relative
}

function folderAllowed(file: string, folders: readonly string[]): boolean {
  return folders.some((folder) => file === folder || file.startsWith(`${folder}/`))
}

function allowedLabel(folders: readonly string[]): string {
  return folders.map((folder) => folder.startsWith("packages/") ? folder.slice("packages/".length) : folder).join(" or ")
}

function typeLabel(checker: ts.TypeChecker, type: ts.Type): string {
  const symbol = type.aliasSymbol ?? namedSymbol(type)
  return symbol === undefined ? checker.typeToString(type) : symbol.getName()
}

function posixRelative(root: string, fileName: string): string {
  return path.relative(root, fileName).split(path.sep).join("/")
}
