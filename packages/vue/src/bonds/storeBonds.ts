import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import type { ContentEntry, SourceFile } from "@bloupdev/core"
import { atomOfFile, cachedProgram, relativePosix, sourceFile, storeAccessBond, uniqueSorted, type Bond } from "@bloupdev/ts-recommended"
import { cachedScriptProgram, type SfcScriptInput } from "../sfcScript.ts"

type Origin =
  | { kind: "store" | "refs"; target: string; name: string }
  | { kind: "member"; target: string; member: string; name: string }

type Resolve = { checker: ts.TypeChecker; root: string }

type Scan = Resolve & {
  atom: string
  file: string
  source: ts.SourceFile
  bonds: Bond[]
  offset: number
}

export function storeBonds(input: { root: string; atom: string; content: readonly ContentEntry[] }): Bond[] {
  const files = input.content.filter((entry): entry is SourceFile => sameOnDisk(input.root, entry))
  if (files.length === 0) return []
  const program = cachedProgram(input.root)
  if (program === undefined) return []
  const checker = program.getTypeChecker()
  const found: Bond[] = []
  for (const entry of files) {
    const source = sourceFile(program, input.root, entry.path.path)
    if (source === undefined) continue
    found.push(...bondsIn({ checker, root: input.root, atom: input.atom, file: entry.path.path, source, bonds: [], offset: 0 }))
  }
  return uniqueSorted(found)
}

export function storeOriginOf(node: ts.Node, checker: ts.TypeChecker, root: string): Origin | undefined {
  if (!ts.isExpression(node)) return undefined
  const seen = new Set<ts.Symbol>()
  const inner = unwrap(node)
  if (!ts.isExpression(inner)) return undefined
  const resolve = { checker, root }
  if (ts.isIdentifier(inner)) return originOf(inner, resolve, seen)
  return originOfInitializer(inner, resolve, seen)
}

export function storeBondsInText(input: SfcScriptInput): Bond[] {
  const opened = cachedScriptProgram(input.root, input.file, input)
  if (opened === undefined) return []
  return bondsIn({
    checker: opened.program.getTypeChecker(),
    root: input.root,
    atom: input.atom,
    file: input.file,
    source: opened.source,
    bonds: [],
    offset: input.offset,
  })
}

function sameOnDisk(root: string, entry: ContentEntry): entry is SourceFile {
  if (!("text" in entry)) return false
  const name = path.posix.basename(entry.path.path)
  if (!name.endsWith(".ts") || name.endsWith(".test.ts")) return false
  const absolute = path.resolve(root, entry.path.path)
  if (!existsSync(absolute)) return false
  return readFileSync(absolute, "utf8") === entry.text
}

function bondsIn(scan: Scan): Bond[] {
  const visit = (node: ts.Node, parent: ts.Node | undefined): void => {
    if (!inType(node)) {
      if (ts.isCallExpression(node)) callUse(scan, node)
      else if (ts.isPropertyAccessExpression(node)) propertyUse(scan, node, parent)
      else if (ts.isIdentifier(node)) identifierUse(scan, node, parent)
    }
    ts.forEachChild(node, (child) => visit(child, node))
  }
  visit(scan.source, undefined)
  return scan.bonds
}

function inType(node: ts.Node): boolean {
  return ts.findAncestor(node, ts.isTypeNode) !== undefined
}

function callUse(scan: Scan, node: ts.CallExpression): void {
  const callee = unwrap(node.expression)
  if (ts.isPropertyAccessExpression(callee)) {
    const origin = originOf(callee.expression, scan)
    if (origin === undefined || origin.kind === "member") return
    record(scan, origin.target, callee.name.text, node)
    return
  }
  if (!ts.isIdentifier(callee)) return
  const origin = originOf(callee, scan)
  if (origin?.kind !== "member") return
  record(scan, origin.target, origin.member, node)
}

function propertyUse(scan: Scan, node: ts.PropertyAccessExpression, parent: ts.Node | undefined): void {
  if (parent !== undefined && ts.isCallExpression(parent) && unwrap(parent.expression) === node) return
  const origin = originOf(node.expression, scan)
  if (origin === undefined || origin.kind === "member") return
  record(scan, origin.target, node.name.text, node)
}

function identifierUse(scan: Scan, node: ts.Identifier, parent: ts.Node | undefined): void {
  if (parent === undefined || !isValueReference(node, parent)) return
  if (ts.isCallExpression(parent) && unwrap(parent.expression) === node) return
  const origin = originOf(node, scan)
  if (origin?.kind !== "member") return
  record(scan, origin.target, origin.member, node)
}

function isValueReference(node: ts.Identifier, parent: ts.Node): boolean {
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false
  if (ts.isBindingElement(parent) || ts.isImportSpecifier(parent) || ts.isExportSpecifier(parent)) return false
  if (ts.isVariableDeclaration(parent) && parent.name === node) return false
  if (ts.isImportClause(parent) || ts.isNamespaceImport(parent)) return false
  if (ts.isLabeledStatement(parent) && parent.label === node) return false
  return true
}

function record(scan: Scan, target: string, member: string, node: ts.Node): void {
  scan.bonds.push(storeAccessBond({
    from: scan.atom,
    to: target,
    member,
    at: { file: scan.file, start: node.getStart(scan.source) + scan.offset, end: node.getEnd() + scan.offset },
  }))
}

function originOf(node: ts.Node, scan: Resolve, seen = new Set<ts.Symbol>()): Origin | undefined {
  const inner = unwrap(node)
  if (!ts.isIdentifier(inner)) return undefined
  const symbol = scan.checker.getSymbolAtLocation(inner)
  if (symbol === undefined || seen.has(symbol)) return undefined
  seen.add(symbol)
  const decl = symbol.valueDeclaration ?? symbol.declarations?.[0]
  if (decl === undefined) return undefined
  if (ts.isVariableDeclaration(decl)) return originOfInitializer(decl.initializer, scan, seen)
  if (ts.isBindingElement(decl)) return originOfBinding(decl, scan, seen)
  return undefined
}

function originOfInitializer(expr: ts.Expression | undefined, scan: Resolve, seen: Set<ts.Symbol>): Origin | undefined {
  if (expr === undefined) return undefined
  const inner = unwrap(expr)
  if (ts.isCallExpression(inner) && named(inner, /^use[A-Z]/)) {
    const target = targetOf(inner, scan)
    const name = calleeName(inner)
    if (target === undefined || name === undefined) return undefined
    return { kind: "store", target, name }
  }
  if (ts.isCallExpression(inner) && named(inner, "storeToRefs")) return refsOrigin(inner, scan, seen)
  if (!ts.isIdentifier(inner)) return undefined
  const followed = originOf(inner, scan, seen)
  if (followed?.kind === "store" || followed?.kind === "refs") return followed
  return undefined
}

function refsOrigin(node: ts.CallExpression, scan: Resolve, seen: Set<ts.Symbol>): Origin | undefined {
  const followed = originOfInitializer(node.arguments[0], scan, seen)
  if (followed?.kind !== "store") return undefined
  return { kind: "refs", target: followed.target, name: followed.name }
}

function originOfBinding(element: ts.BindingElement, scan: Resolve, seen: Set<ts.Symbol>): Origin | undefined {
  const member = bindingMember(element)
  if (member === undefined) return undefined
  const pattern = element.parent
  if (!ts.isObjectBindingPattern(pattern) || !ts.isVariableDeclaration(pattern.parent)) return undefined
  const init = originOfInitializer(pattern.parent.initializer, scan, seen)
  if (init === undefined || init.kind === "member") return undefined
  return { kind: "member", target: init.target, member, name: init.name }
}

function bindingMember(element: ts.BindingElement): string | undefined {
  if (element.dotDotDotToken !== undefined) return undefined
  const property = element.propertyName
  if (property === undefined) return ts.isIdentifier(element.name) ? element.name.text : undefined
  if (ts.isIdentifier(property) || ts.isStringLiteral(property)) return property.text
  return undefined
}

function named(node: ts.CallExpression, expected: string | RegExp): boolean {
  const name = calleeName(node)
  if (name === undefined) return false
  return typeof expected === "string" ? name === expected : expected.test(name)
}

function calleeName(node: ts.CallExpression): string | undefined {
  const expr = unwrap(node.expression)
  if (ts.isIdentifier(expr)) return expr.text
  if (ts.isPropertyAccessExpression(expr)) return expr.name.text
  return undefined
}

function targetOf(node: ts.CallExpression, scan: Resolve): string | undefined {
  const symbol = scan.checker.getSymbolAtLocation(unwrap(node.expression))
  if (symbol === undefined) return undefined
  const resolved = (symbol.flags & ts.SymbolFlags.Alias) === 0 ? symbol : scan.checker.getAliasedSymbol(symbol)
  const decl = resolved.valueDeclaration ?? resolved.declarations?.[0]
  if (decl === undefined) return undefined
  const relative = relativePosix(scan.root, decl.getSourceFile().fileName)
  if (relative === undefined || relative.split("/").includes("node_modules")) return undefined
  return atomOfFile(scan.root, relative) ?? relative
}

function unwrap(node: ts.Node): ts.Node {
  let current = node
  while (
    ts.isParenthesizedExpression(current)
    || ts.isAsExpression(current)
    || ts.isSatisfiesExpression(current)
    || ts.isTypeAssertionExpression(current)
    || ts.isNonNullExpression(current)
  ) {
    current = current.expression
  }
  return current
}
