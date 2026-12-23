import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import type { ScopeCheck } from "@bloupdev/core"
import { cachedProgram, sourceFile } from "@bloupdev/ts-recommended"
import { storeOriginOf } from "../bonds/storeBonds.ts"
import { renderedComponents } from "../bonds/vueBonds.ts"
import { cachedScriptProgram, sfcScript } from "../sfcScript.ts"

const registrationDefault = ["app.component("]
const supportDefault = ["int.test"]

type Rules = {
  markers: readonly string[]
  support: readonly string[]
  allowed: ReadonlySet<string>
}

type Opened = { checker: ts.TypeChecker; source: ts.SourceFile; root: string }

export function vueBondVisibility(options?: {
  globalRegistration?: readonly string[]
  intTestFolders?: readonly string[]
  allowedComponents?: readonly string[]
}): ScopeCheck {
  const rules: Rules = {
    markers: options?.globalRegistration ?? registrationDefault,
    support: options?.intTestFolders ?? supportDefault,
    allowed: new Set(options?.allowedComponents ?? []),
  }
  return ({ root, paths }) => {
    const lines = paths.flatMap((entry) => entry.type === "file" ? linesFor(root, entry.path, rules) : [])
    const unique = [...new Set(lines)].sort()
    return unique.length === 0 ? [true] : [false, unique]
  }
}

function linesFor(root: string, file: string, rules: Rules): string[] {
  if (file.endsWith(".test.ts") || inFolder(file, rules.support)) return []
  const text = readText(root, file)
  if (text === undefined) return []
  const lines = renderLines(file, text, rules.allowed)
  const registration = registrationLine(file, text, rules.markers)
  if (registration !== undefined) lines.push(registration)
  lines.push(...storeLines(root, file, text))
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

function registrationLine(file: string, text: string, markers: readonly string[]): string | undefined {
  if (!file.endsWith(".ts") && !file.endsWith(".vue")) return undefined
  if (!markers.some((marker) => text.includes(marker))) return undefined
  return `${file}: components must be imported explicitly, not registered globally`
}

function renderLines(file: string, text: string, allowed: ReadonlySet<string>): string[] {
  if (!file.endsWith(".vue")) return []
  return renderedComponents(text)
    .filter((tag) => !tag.imported && !allowed.has(tag.name))
    .map((tag) => `${file}: ${tag.name} is rendered but not imported`)
}

function storeLines(root: string, file: string, text: string): string[] {
  if (!/use[A-Z]/.test(text)) return []
  const opened = openFile(root, file, text)
  if (opened === undefined) return []
  return collectStores(opened, file)
}

function openFile(root: string, file: string, text: string): Opened | undefined {
  if (file.endsWith(".d.ts")) return undefined
  if (file.endsWith(".vue")) return openVue(root, file, text)
  if (file.endsWith(".ts")) return openTypeScript(root, file)
  return undefined
}

function openVue(root: string, file: string, text: string): Opened | undefined {
  const script = sfcScript(file, text)
  if (script === undefined) return undefined
  const opened = cachedScriptProgram(root, file, script)
  if (opened === undefined) return undefined
  return { checker: opened.program.getTypeChecker(), source: opened.source, root }
}

function openTypeScript(root: string, file: string): Opened | undefined {
  const program = cachedProgram(root)
  if (program === undefined) return undefined
  const source = sourceFile(program, root, file)
  if (source === undefined) return undefined
  return { checker: program.getTypeChecker(), source, root }
}

function collectStores(opened: Opened, file: string): string[] {
  const lines = new Set<string>()
  const visit = (node: ts.Node): void => {
    if (!inType(node)) noteStore(opened, file, node, lines)
    ts.forEachChild(node, visit)
  }
  visit(opened.source)
  return [...lines]
}

function inType(node: ts.Node): boolean {
  return ts.findAncestor(node, ts.isTypeNode) !== undefined
}

function noteStore(opened: Opened, file: string, node: ts.Node, lines: Set<string>): void {
  if (ts.isCallExpression(node)) noteCall(opened, file, node, lines)
  else if (ts.isElementAccessExpression(node)) noteIndex(opened, file, node, lines)
}

function noteCall(opened: Opened, file: string, node: ts.CallExpression, lines: Set<string>): void {
  if (isStoreToRefs(node.expression)) return
  for (const argument of node.arguments) notePassed(opened, file, argument, lines)
}

function isStoreToRefs(expression: ts.Expression): boolean {
  const inner = ts.isParenthesizedExpression(expression) ? expression.expression : expression
  if (ts.isIdentifier(inner)) return inner.text === "storeToRefs"
  if (ts.isPropertyAccessExpression(inner)) return inner.name.text === "storeToRefs"
  return false
}

function notePassed(opened: Opened, file: string, argument: ts.Expression, lines: Set<string>): void {
  const name = storeName(opened, argument)
  if (name === undefined) return
  lines.add(`${file}: the store from ${name} must not be passed to another atom`)
}

function noteIndex(opened: Opened, file: string, node: ts.ElementAccessExpression, lines: Set<string>): void {
  const name = storeName(opened, node.expression)
  if (name === undefined) return
  lines.add(`${file}: dynamic store keys are refused`)
}

function storeName(opened: Opened, expression: ts.Expression): string | undefined {
  const origin = storeOriginOf(expression, opened.checker, opened.root)
  if (origin === undefined || origin.kind === "member") return undefined
  return origin.name
}
