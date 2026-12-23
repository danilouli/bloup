import { readFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import type { AtomExecutionKind } from "../traits/typing.ts"
import { rangeCovers, type RawRange } from "./v8Ranges.ts"

type ExportedFunction = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction

export function atomRan(input: {
  root: string
  entry: string
  executionKind: AtomExecutionKind
  ranges: readonly RawRange[]
}): boolean {
  const body = input.executionKind === "logic" ? readBody(path.join(input.root, input.entry)) : undefined
  if (body === undefined) return input.ranges.some((range) => range.count > 0)
  return rangeCovers(input.ranges, { file: input.entry, start: body.start, end: body.end })
}

function readBody(file: string): { start: number; end: number } | undefined {
  const text = readText(file)
  if (text === undefined) return undefined
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const fn = firstExportedFunction(source)
  if (fn?.body === undefined) return undefined
  return { start: fn.body.getStart(source), end: fn.body.getEnd() }
}

function readText(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8")
  } catch {
    return undefined
  }
}

function firstExportedFunction(source: ts.SourceFile): ExportedFunction | undefined {
  const names = reexportedNames(source)
  for (const statement of source.statements) {
    const found = functionOf(statement, names)
    if (found !== undefined) return found
  }
  return undefined
}

function functionOf(statement: ts.Statement, names: ReadonlySet<string>): ExportedFunction | undefined {
  if (ts.isFunctionDeclaration(statement)) return exportedDeclaration(statement, names)
  if (ts.isVariableStatement(statement)) return exportedInitializer(statement, names)
  if (!ts.isExportAssignment(statement)) return undefined
  return asFunction(unwrap(statement.expression))
}

function exportedDeclaration(statement: ts.FunctionDeclaration, names: ReadonlySet<string>): ts.FunctionDeclaration | undefined {
  if (statement.body === undefined) return undefined
  if (hasExportModifier(statement)) return statement
  if (statement.name !== undefined && names.has(statement.name.text)) return statement
  return undefined
}

function exportedInitializer(statement: ts.VariableStatement, names: ReadonlySet<string>): ExportedFunction | undefined {
  const statementExported = hasExportModifier(statement)
  for (const declaration of statement.declarationList.declarations) {
    if (!statementExported && !nameExported(declaration.name, names)) continue
    const fn = declaration.initializer === undefined ? undefined : asFunction(unwrap(declaration.initializer))
    if (fn !== undefined) return fn
  }
  return undefined
}

function asFunction(node: ts.Expression): ExportedFunction | undefined {
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return node
  return undefined
}

function unwrap(expression: ts.Expression): ts.Expression {
  if (ts.isParenthesizedExpression(expression)) return unwrap(expression.expression)
  if (ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression) || ts.isTypeAssertionExpression(expression)) {
    return unwrap(expression.expression)
  }
  return expression
}

function nameExported(name: ts.BindingName, names: ReadonlySet<string>): boolean {
  return ts.isIdentifier(name) && names.has(name.text)
}

function hasExportModifier(node: ts.Node): boolean {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined
  return modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false
}

function reexportedNames(source: ts.SourceFile): Set<string> {
  const names = new Set<string>()
  for (const statement of source.statements) {
    if (!ts.isExportDeclaration(statement) || statement.exportClause === undefined || !ts.isNamedExports(statement.exportClause)) continue
    for (const element of statement.exportClause.elements) {
      if (!element.isTypeOnly) names.add((element.propertyName ?? element.name).text)
    }
  }
  return names
}
