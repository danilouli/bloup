import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import { expandWorkspace } from "@bloupdev/ts-recommended"
import { toPosixRelative as rel } from "../../injectionTypes/workspaceTypeProgram/index.ts"
import type { ImportGraph, PackageInfo, ValuePackageImport } from "./typing.ts"

type Manifest = {
  name?: string
  workspaces?: string[]
  exports?: string | Record<string, string | { import?: string; default?: string; require?: string }>
}

type ResolveCtx = {
  root: string
  packages: readonly PackageInfo[]
}

function readJson(file: string): Manifest {
  return JSON.parse(readFileSync(file, "utf8")) as Manifest
}

function exportTarget(value: string | { import?: string; default?: string; require?: string }): string | null {
  if (typeof value === "string") return value
  return value.import ?? value.default ?? value.require ?? null
}

function packageExports(manifest: Manifest): Record<string, string> {
  const raw = manifest.exports
  if (raw === undefined) return { ".": "./src/index.ts" }
  if (typeof raw === "string") return { ".": raw }
  const mapped: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw)) {
    const target = exportTarget(value)
    if (target !== null) mapped[key] = target
  }
  return mapped
}

export function workspacePackageInfos(root: string): PackageInfo[] {
  return (readJson(path.join(root, "package.json")).workspaces ?? [])
    .flatMap((pattern) => expandWorkspace(root, pattern))
    .filter((dir) => existsSync(path.join(root, dir, "package.json")))
    .map((dir) => {
      const manifest = readJson(path.join(root, dir, "package.json"))
      return { dir, name: manifest.name ?? dir, exports: packageExports(manifest) }
    })
}

function skipDir(name: string): boolean {
  return name === "node_modules" || name.startsWith(".")
}

function isSourceTs(name: string): boolean {
  return name.endsWith(".ts") && !name.endsWith(".d.ts") && !name.endsWith(".test.ts")
}

function walkEntry(dir: string, entry: { name: string; isDirectory(): boolean }): string[] {
  const full = path.join(dir, entry.name)
  if (entry.isDirectory()) return skipDir(entry.name) ? [] : walkTsFiles(full)
  return isSourceTs(entry.name) ? [full] : []
}

function walkTsFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => walkEntry(dir, entry))
}

function resolveFile(absoluteWithoutExt: string): string | null {
  const candidates = [
    absoluteWithoutExt,
    `${absoluteWithoutExt}.ts`,
    `${absoluteWithoutExt}.tsx`,
    path.join(absoluteWithoutExt, "index.ts"),
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

function resolveRelative(importerAbs: string, specifier: string): string | null {
  return resolveFile(path.resolve(path.dirname(importerAbs), specifier))
}

export function workspacePackageName(specifier: string): string | undefined {
  if (!specifier.startsWith("@")) return undefined
  const parts = specifier.split("/")
  if (parts.length < 2) return undefined
  return `${parts[0]}/${parts[1]}`
}

function subpathOf(specifier: string, pkgName: string): string {
  if (specifier === pkgName) return "."
  return `.${specifier.slice(pkgName.length)}`
}

function resolvePackageEntry(ctx: ResolveCtx, specifier: string): string | null {
  const pkgName = workspacePackageName(specifier)
  if (pkgName === undefined) return null
  const pkg = ctx.packages.find((entry) => entry.name === pkgName)
  if (pkg === undefined) return null
  const target = pkg.exports[subpathOf(specifier, pkgName)]
  if (target === undefined) return null
  return resolveFile(path.resolve(ctx.root, pkg.dir, target))
}

function resolveModule(ctx: ResolveCtx, importerAbs: string, specifier: string): string | null {
  return specifier.startsWith(".")
    ? resolveRelative(importerAbs, specifier)
    : resolvePackageEntry(ctx, specifier)
}

function parseSource(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
}

function isTypeOnlyImport(node: ts.ImportDeclaration): boolean {
  return node.importClause?.isTypeOnly === true
}

function isTypeOnlyExport(node: ts.ExportDeclaration): boolean {
  return node.isTypeOnly
}

function valueImportNames(node: ts.ImportDeclaration): string[] {
  const clause = node.importClause
  if (clause === undefined || clause.isTypeOnly) return []
  const named = clause.namedBindings
  if (named === undefined || !ts.isNamedImports(named)) return []
  return named.elements
    .filter((element) => !element.isTypeOnly)
    .map((element) => (element.propertyName ?? element.name).text)
}

function hasExportedModifier(modifiers: readonly ts.ModifierLike[] | undefined): boolean {
  return modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) === true
}

function exportedDeclaration(statement: ts.Statement, name: string): boolean {
  if (!ts.isFunctionDeclaration(statement) && !ts.isClassDeclaration(statement)) return false
  return statement.name?.text === name && hasExportedModifier(statement.modifiers)
}

function exportedVariable(statement: ts.Statement, name: string): boolean {
  if (!ts.isVariableStatement(statement) || !hasExportedModifier(statement.modifiers)) return false
  return statement.declarationList.declarations.some(
    (declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === name,
  )
}

function localDeclaresName(statement: ts.Statement, name: string): boolean {
  return exportedDeclaration(statement, name) || exportedVariable(statement, name)
}

function localExportFile(source: ts.SourceFile, name: string): boolean {
  return source.statements.some((statement) => localDeclaresName(statement, name))
}

function namedExportAlias(element: ts.ExportSpecifier, name: string): string | null {
  if (element.isTypeOnly || element.name.text !== name) return null
  return (element.propertyName ?? element.name).text
}

function reexportMatch(statement: ts.ExportDeclaration, name: string): string | null {
  if (statement.exportClause === undefined) return name
  if (!ts.isNamedExports(statement.exportClause)) return null
  for (const element of statement.exportClause.elements) {
    const alias = namedExportAlias(element, name)
    if (alias !== null) return alias
  }
  return null
}

type ReexportTarget = { fileAbs: string; name: string }
type NamedLookup = { ctx: ResolveCtx; fileAbs: string; name: string }

function isValueReexport(statement: ts.Statement): statement is ts.ExportDeclaration {
  return ts.isExportDeclaration(statement) && !isTypeOnlyExport(statement)
}

function reexportModuleText(statement: ts.ExportDeclaration): string | null {
  const specifier = statement.moduleSpecifier
  if (specifier === undefined || !ts.isStringLiteral(specifier)) return null
  return specifier.text
}

function reexportTarget(lookup: NamedLookup, statement: ts.Statement): ReexportTarget | null {
  if (!isValueReexport(statement)) return null
  const moduleText = reexportModuleText(statement)
  if (moduleText === null) return null
  const fromName = reexportMatch(statement, lookup.name)
  if (fromName === null) return null
  const targetAbs = resolveModule(lookup.ctx, lookup.fileAbs, moduleText)
  if (targetAbs === null) return null
  return { fileAbs: targetAbs, name: fromName }
}

function resolveViaReexport(lookup: NamedLookup, statement: ts.Statement): string | null {
  const next = reexportTarget(lookup, statement)
  if (next === null) return null
  return resolveExportName(lookup.ctx, next.fileAbs, next.name)
}

function followReexports(lookup: NamedLookup, source: ts.SourceFile): string | null {
  for (const statement of source.statements) {
    const resolved = resolveViaReexport(lookup, statement)
    if (resolved !== null) return resolved
  }
  return null
}

function resolveExportName(ctx: ResolveCtx, fileAbs: string, name: string): string | null {
  if (!existsSync(fileAbs)) return null
  const source = parseSource(fileAbs)
  if (localExportFile(source, name)) return fileAbs
  return followReexports({ ctx, fileAbs, name }, source)
}

function atomFromNamedImport(lookup: NamedLookup, moduleText: string): string | null {
  const targetAbs = resolveModule(lookup.ctx, lookup.fileAbs, moduleText)
  if (targetAbs === null) return null
  const resolved = resolveExportName(lookup.ctx, targetAbs, lookup.name)
  return resolved === null ? null : rel(lookup.ctx.root, resolved)
}

function atomsFromImport(ctx: ResolveCtx, importerAbs: string, statement: ts.Statement): string[] {
  if (!ts.isImportDeclaration(statement) || isTypeOnlyImport(statement)) return []
  const moduleSpecifier = statement.moduleSpecifier
  if (!ts.isStringLiteral(moduleSpecifier)) return []
  return valueImportNames(statement)
    .map((name) => atomFromNamedImport({ ctx, fileAbs: importerAbs, name }, moduleSpecifier.text))
    .filter((atom): atom is string => atom !== null)
}

function usedAtomsFromFile(ctx: ResolveCtx, importerAbs: string): string[] {
  if (!existsSync(importerAbs)) return []
  const atoms = parseSource(importerAbs).statements.flatMap((statement) =>
    atomsFromImport(ctx, importerAbs, statement),
  )
  return [...new Set(atoms)].sort()
}

export function allSourceRelFiles(root: string): string[] {
  return workspacePackageInfos(root)
    .flatMap((pkg) => walkTsFiles(path.join(root, pkg.dir)))
    .map((absolute) => rel(root, absolute))
    .sort()
}

export function buildImportGraph(root: string): ImportGraph {
  const packages = workspacePackageInfos(root)
  const files = allSourceRelFiles(root)
  const ctx: ResolveCtx = { root, packages }
  const cache = new Map<string, string[]>()
  return {
    usedAtoms(importer: string): string[] {
      const cached = cache.get(importer)
      if (cached !== undefined) return cached
      const atoms = usedAtomsFromFile(ctx, path.join(root, importer))
      cache.set(importer, atoms)
      return atoms
    },
    sourceFiles(): readonly string[] {
      return files
    },
  }
}

export function unionImportGraphs(left: ImportGraph, right: ImportGraph): ImportGraph {
  const files = [...new Set([...left.sourceFiles(), ...right.sourceFiles()])].sort()
  return {
    usedAtoms(importer: string): string[] {
      return [...new Set([...left.usedAtoms(importer), ...right.usedAtoms(importer)])].sort()
    },
    sourceFiles(): readonly string[] {
      return files
    },
  }
}

export function packageDirOf(root: string, relativeFile: string): string | null {
  const match = workspacePackageInfos(root).find(
    (pkg) => relativeFile === pkg.dir || relativeFile.startsWith(`${pkg.dir}/`),
  )
  return match?.dir ?? null
}

function namedBindingsHaveValue(named: ts.NamedImportBindings | undefined): boolean {
  if (named === undefined) return false
  if (ts.isNamespaceImport(named)) return true
  return named.elements.some((element) => !element.isTypeOnly)
}

function importHasValue(statement: ts.ImportDeclaration): boolean {
  const clause = statement.importClause
  if (clause === undefined || clause.isTypeOnly) return false
  if (clause.name !== undefined) return true
  return namedBindingsHaveValue(clause.namedBindings)
}

function packageNameFromImport(statement: ts.ImportDeclaration): string | null {
  const moduleSpecifier = statement.moduleSpecifier
  if (!ts.isStringLiteral(moduleSpecifier) || moduleSpecifier.text.startsWith(".")) return null
  return workspacePackageName(moduleSpecifier.text) ?? null
}

function valueImportEntry(
  relative: string,
  statement: ts.Statement,
  byName: Map<string, PackageInfo>,
): ValuePackageImport | null {
  if (!ts.isImportDeclaration(statement) || !importHasValue(statement)) return null
  const pkgName = packageNameFromImport(statement)
  if (pkgName === null) return null
  const pkg = byName.get(pkgName)
  if (pkg === undefined) return null
  return { file: relative, packageName: pkgName, packageDir: pkg.dir }
}

function valueImportsInFile(
  root: string,
  relative: string,
  byName: Map<string, PackageInfo>,
): ValuePackageImport[] {
  return parseSource(path.join(root, relative)).statements
    .map((statement) => valueImportEntry(relative, statement, byName))
    .filter((entry): entry is ValuePackageImport => entry !== null)
}

export function valuePackageImports(root: string): ValuePackageImport[] {
  const packages = workspacePackageInfos(root)
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]))
  return allSourceRelFiles(root).flatMap((relative) => valueImportsInFile(root, relative, byName))
}
