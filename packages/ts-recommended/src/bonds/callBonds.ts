import path from "node:path"
import ts from "typescript"
import type { ContentEntry, SourceFile } from "@bloupdev/core"
import { callBond } from "./bondId.ts"
import { atomOfFile, resolveImport } from "./resolveImport.ts"
import type { Bond } from "./typing.ts"

type Binding = { specifier: string; namespace: boolean }

export function callBonds(input: { root: string; atom: string; content: readonly ContentEntry[] }): Bond[] {
  const found: Bond[] = []
  for (const entry of input.content) {
    if (!scannedSource(entry)) continue
    found.push(...bondsIn(input.root, input.atom, entry))
  }
  return uniqueSorted(found)
}

export function scannedSource(entry: ContentEntry): entry is SourceFile {
  if (!("text" in entry)) return false
  const name = path.posix.basename(entry.path.path)
  return name.endsWith(".ts") && !name.endsWith(".test.ts")
}

function bondsIn(root: string, atom: string, entry: SourceFile): Bond[] {
  return callBondsInText({ root, atom, file: entry.path.path.split(path.sep).join("/"), text: entry.text })
}

export function callBondsInText(input: {
  root: string
  atom: string
  file: string
  text: string
  offset?: number
}): Bond[] {
  const source = ts.createSourceFile(input.file, input.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const bindings = valueBindings(source)
  const targets = new Map<string, string | undefined>()
  const bonds: Bond[] = []
  const offset = input.offset ?? 0
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const bond = bondAt(input.root, input.atom, input.file, source, node, bindings, targets, offset)
      if (bond !== undefined) bonds.push(bond)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return bonds
}

function valueBindings(source: ts.SourceFile): Map<string, Binding> {
  const bindings = new Map<string, Binding>()
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue
    const clause = statement.importClause
    const specifier = specifierText(statement.moduleSpecifier)
    if (clause === undefined || clause.isTypeOnly || specifier === undefined) continue
    rememberClause(bindings, clause, specifier)
  }
  return bindings
}

function specifierText(node: ts.Expression): string | undefined {
  return ts.isStringLiteral(node) ? node.text : undefined
}

function rememberClause(bindings: Map<string, Binding>, clause: ts.ImportClause, specifier: string): void {
  if (clause.name !== undefined) bindings.set(clause.name.text, { specifier, namespace: false })
  const named = clause.namedBindings
  if (named === undefined) return
  if (ts.isNamespaceImport(named)) {
    bindings.set(named.name.text, { specifier, namespace: true })
    return
  }
  for (const element of named.elements) {
    if (!element.isTypeOnly) bindings.set(element.name.text, { specifier, namespace: false })
  }
}

function bondAt(
  root: string,
  atom: string,
  file: string,
  source: ts.SourceFile,
  node: ts.CallExpression,
  bindings: Map<string, Binding>,
  targets: Map<string, string | undefined>,
  offset: number,
): Bond | undefined {
  const specifier = calledSpecifier(node.expression, bindings)
  if (specifier === undefined) return undefined
  const to = targetAtom(root, file, specifier, targets)
  if (to === undefined) return undefined
  return callBond({ from: atom, to, at: { file, start: node.getStart(source) + offset, end: node.getEnd() + offset } })
}

function calledSpecifier(expression: ts.Expression, bindings: Map<string, Binding>): string | undefined {
  if (ts.isIdentifier(expression)) return bindings.get(expression.text)?.specifier
  const rootName = namespaceRoot(expression)
  if (rootName === undefined) return undefined
  const binding = bindings.get(rootName)
  return binding?.namespace === true ? binding.specifier : undefined
}

function namespaceRoot(expression: ts.Expression): string | undefined {
  if (!ts.isPropertyAccessExpression(expression)) return undefined
  if (ts.isIdentifier(expression.expression)) return expression.expression.text
  return namespaceRoot(expression.expression)
}

function targetAtom(root: string, file: string, specifier: string, targets: Map<string, string | undefined>): string | undefined {
  const key = `${file}\0${specifier}`
  if (targets.has(key)) return targets.get(key)
  const resolved = resolveImport(root, file, specifier)
  const atom = resolved === undefined ? undefined : atomOfFile(root, resolved)
  targets.set(key, atom)
  return atom
}

export function uniqueSorted(bonds: readonly Bond[]): Bond[] {
  const byId = new Map<string, Bond>()
  for (const bond of bonds) {
    if (!byId.has(bond.id)) byId.set(bond.id, bond)
  }
  return [...byId.values()].sort(compareBonds)
}

function compareBonds(left: Bond, right: Bond): number {
  if (left.to !== right.to) return left.to < right.to ? -1 : 1
  if (left.at.file !== right.at.file) return left.at.file < right.at.file ? -1 : 1
  return left.at.start - right.at.start
}
