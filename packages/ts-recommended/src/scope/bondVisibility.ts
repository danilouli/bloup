import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import type { ScopeCheck } from "@bloupdev/core"
import { resolveImport } from "../bonds/resolveImport.ts"

const scenarioDefault = ["int.test.ts"]
const supportDefault = ["int.test"]
const defaultAtomEntries = new Set(["main.ts", "main.vue", "unit.test.ts"])

type Rules = {
  scenarios: readonly string[]
  support: readonly string[]
  atomEntries: ReadonlySet<string>
}

export function bondVisibility(options?: {
  intTestFiles?: readonly string[]
  intTestFolders?: readonly string[]
  atomEntries?: readonly string[]
}): ScopeCheck {
  const rules: Rules = {
    scenarios: options?.intTestFiles ?? scenarioDefault,
    support: options?.intTestFolders ?? supportDefault,
    atomEntries: options?.atomEntries === undefined ? defaultAtomEntries : new Set(options.atomEntries),
  }
  return ({ root, paths }) => {
    const lines = paths.flatMap((entry) => entry.type === "file" ? linesFor(root, entry.path, rules) : [])
    const unique = [...new Set(lines)].sort()
    return unique.length === 0 ? [true] : [false, unique]
  }
}

function linesFor(root: string, file: string, rules: Rules): string[] {
  if (!integrationFile(file, rules)) return []
  const text = readText(root, file)
  if (text === undefined) return []
  const lines: string[] = []
  const dynamic = dynamicLine(file, text)
  if (dynamic !== undefined) lines.push(dynamic)
  const sibling = siblingLine(root, file, text, rules)
  if (sibling !== undefined) lines.push(sibling)
  return lines
}

function readText(root: string, file: string): string | undefined {
  const absolute = path.resolve(root, file)
  if (!existsSync(absolute)) return undefined
  return readFileSync(absolute, "utf8")
}

function inFolder(file: string, folders: readonly string[]): boolean {
  return file.split("/").some((part) => folders.includes(part))
}

function integrationFile(file: string, rules: Rules): boolean {
  return rules.scenarios.includes(path.posix.basename(file)) || inFolder(file, rules.support)
}

function scenarioFile(file: string, rules: Rules): boolean {
  return rules.scenarios.includes(path.posix.basename(file)) && !inFolder(file, rules.support)
}

function dynamicLine(file: string, text: string): string | undefined {
  if (!file.endsWith(".ts") && !file.endsWith(".tsx")) return undefined
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const source = parseText(file, text, kind)
  if (!hasDynamicImport(source)) return undefined
  return `${file}: integration tests must not use dynamic imports`
}

function parseText(file: string, text: string, kind: ts.ScriptKind): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind)
}

function hasDynamicImport(source: ts.SourceFile): boolean {
  let found = false
  const visit = (node: ts.Node): void => {
    if (found || inType(node)) return
    if (ts.isCallExpression(node) && dynamicCallee(node.expression)) found = true
    else ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

function inType(node: ts.Node): boolean {
  return ts.findAncestor(node, ts.isTypeNode) !== undefined
}

function dynamicCallee(expression: ts.Expression): boolean {
  const inner = ts.isParenthesizedExpression(expression) ? expression.expression : expression
  if (inner.kind === ts.SyntaxKind.ImportKeyword) return true
  return ts.isIdentifier(inner) && inner.text === "require"
}

function siblingLine(root: string, file: string, text: string, rules: Rules): string | undefined {
  if (!scenarioFile(file, rules)) return undefined
  const source = parseText(file, text, ts.ScriptKind.TS)
  const hit = source.statements.some((statement) => siblingImport(root, file, statement, rules))
  if (!hit) return undefined
  return `${file}: do not import a sibling atom directly; use the domain barrel`
}

function siblingImport(root: string, file: string, statement: ts.Statement, rules: Rules): boolean {
  const specifier = relativeSpecifier(statement)
  if (specifier === undefined) return false
  const resolved = resolveImport(root, file, specifier)
  return resolved !== undefined && siblingEntry(root, file, resolved, rules)
}

function relativeSpecifier(statement: ts.Statement): string | undefined {
  if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) return undefined
  const specifier = statement.moduleSpecifier.text
  return specifier.startsWith(".") ? specifier : undefined
}

function siblingEntry(root: string, file: string, resolved: string, rules: Rules): boolean {
  const domain = domainOf(root, file)
  if (domain === undefined || !resolved.startsWith(`${domain}/`)) return false
  return rules.atomEntries.has(path.posix.basename(resolved))
}

function domainOf(root: string, file: string): string | undefined {
  const project = path.resolve(root)
  let dir = path.resolve(project, path.posix.dirname(file))
  for (;;) {
    if (holdsDomain(dir)) return path.relative(project, dir).split(path.sep).join("/")
    if (dir === project) return undefined
    const parent = path.dirname(dir)
    if (parent === dir) return undefined
    dir = parent
  }
}

function holdsDomain(dir: string): boolean {
  return existsSync(path.join(dir, "index.ts")) && existsSync(path.join(dir, "int.test.ts"))
}
