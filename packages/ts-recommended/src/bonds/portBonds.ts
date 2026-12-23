import { existsSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import type { ContentEntry, SourceFile } from "@bloupdev/core"
import { cachedProgram } from "../typescript/program.ts"
import { resolveSymbol, symbolDeclarationPath } from "../typescript/typeDeclaration.ts"
import { portCallBond } from "./bondId.ts"
import { scannedSource, uniqueSorted } from "./callBonds.ts"
import type { Bond } from "./typing.ts"

export const defaultPortFolders: readonly string[] = ["packages/core/domain", "packages/core/extensions"]

export function portBonds(input: {
  root: string
  atom: string
  content: readonly ContentEntry[]
  portFolders?: readonly string[]
}): Bond[] {
  const sources = input.content.filter(sourceOnDisk(input.root))
  if (sources.length === 0) return []
  const program = cachedProgram(input.root)
  if (program === undefined) return []
  const folders = input.portFolders ?? defaultPortFolders
  const found: Bond[] = []
  for (const entry of sources) found.push(...bondsIn(program, input.root, input.atom, entry, folders))
  return uniqueSorted(found)
}

export function portBondsInProgram(input: {
  checker: ts.TypeChecker
  root: string
  atom: string
  file: string
  source: ts.SourceFile
  offset?: number
  portFolders?: readonly string[]
}): Bond[] {
  return scanPorts({
    checker: input.checker,
    root: input.root,
    atom: input.atom,
    file: input.file,
    source: input.source,
    offset: input.offset ?? 0,
    folders: input.portFolders ?? defaultPortFolders,
  })
}

function sourceOnDisk(root: string): (entry: ContentEntry) => entry is SourceFile {
  return (entry): entry is SourceFile => scannedSource(entry) && existsSync(path.resolve(root, entry.path.path))
}

type PortScan = {
  checker: ts.TypeChecker
  root: string
  atom: string
  file: string
  source: ts.SourceFile
  offset: number
  folders: readonly string[]
}

function bondsIn(program: ts.Program, root: string, atom: string, entry: SourceFile, folders: readonly string[]): Bond[] {
  const file = entry.path.path.split(path.sep).join("/")
  const source = program.getSourceFile(path.resolve(root, file))
  if (source === undefined) return []
  return scanPorts({ checker: program.getTypeChecker(), root, atom, file, source, offset: 0, folders })
}

function scanPorts(scan: PortScan): Bond[] {
  const bonds: Bond[] = []
  const visit = (node: ts.Node): void => {
    const bond = ts.isCallExpression(node) ? bondAt(scan, node) : undefined
    if (bond !== undefined) bonds.push(bond)
    ts.forEachChild(node, visit)
  }
  visit(scan.source)
  return bonds
}

function bondAt(scan: PortScan, node: ts.CallExpression): Bond | undefined {
  const access = node.expression
  if (!ts.isPropertyAccessExpression(access) || !ts.isIdentifier(access.name)) return undefined
  const declared = memberFile(scan.checker, scan.root, access)
  if (declared === null || !underPort(declared, scan.folders)) return undefined
  return portCallBond({
    from: scan.atom,
    to: declared,
    member: access.name.text,
    at: { file: scan.file, start: node.getStart(scan.source) + scan.offset, end: node.getEnd() + scan.offset },
  })
}

function memberFile(checker: ts.TypeChecker, root: string, access: ts.PropertyAccessExpression): string | null {
  if (!ts.isIdentifier(access.name)) return null
  const member = checker.getPropertyOfType(checker.getApparentType(receiverType(checker, access.expression)), access.name.text)
  const symbol = resolveSymbol(member, checker)
  return symbol === undefined ? null : symbolDeclarationPath(root, symbol)
}

function receiverType(checker: ts.TypeChecker, receiver: ts.Expression): ts.Type {
  const symbol = resolveSymbol(checker.getSymbolAtLocation(receiver), checker)
  if (symbol === undefined) return checker.getTypeAtLocation(receiver)
  return checker.getTypeOfSymbolAtLocation(symbol, receiver)
}

function underPort(file: string, folders: readonly string[]): boolean {
  return folders.some((folder) => file === folder || file.startsWith(folder.endsWith("/") ? folder : `${folder}/`))
}
