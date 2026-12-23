import { readFileSync } from "node:fs"
import path from "node:path"
import fallow from "@fallow-cli/fallow-node"
import ts from "typescript"
import type { QualityLimits } from "./typing.ts"

export type ScriptExtract = { text: string; lang: "ts" | "tsx" | "js" | "jsx"; offset: number }
export type ScriptExtractor = (file: string, text: string) => ScriptExtract | undefined

const { computeHealth } = fallow

const scriptKinds: Record<string, ts.ScriptKind> = {
  ".ts": ts.ScriptKind.TS,
  ".mts": ts.ScriptKind.TS,
  ".cts": ts.ScriptKind.TS,
  ".tsx": ts.ScriptKind.TSX,
  ".js": ts.ScriptKind.JS,
  ".mjs": ts.ScriptKind.JS,
  ".cjs": ts.ScriptKind.JS,
  ".jsx": ts.ScriptKind.JSX,
}

const countedKinds = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.FunctionDeclaration,
  ts.SyntaxKind.MethodDeclaration,
  ts.SyntaxKind.Constructor,
  ts.SyntaxKind.GetAccessor,
  ts.SyntaxKind.SetAccessor,
  ts.SyntaxKind.FunctionExpression,
  ts.SyntaxKind.ArrowFunction,
])

export type HealthFinding = {
  path: string
  name: string
  line: number
  cyclomatic: number
  cognitive: number
  param_count: number
  line_count: number
}

type ComputeHealth = (options: {
  root: string
  maxCyclomatic: number
  maxCognitive: number
  complexity: true
}) => Promise<{ findings: HealthFinding[] }>

type HealthInput = {
  root: string
  files: readonly string[]
  limits: QualityLimits
  compute?: ComputeHealth
  extractScript?: ScriptExtractor
}

type Counted = ts.FunctionDeclaration | ts.MethodDeclaration | ts.ConstructorDeclaration | ts.GetAccessorDeclaration | ts.SetAccessorDeclaration | ts.FunctionExpression | ts.ArrowFunction

type ParamScan = {
  file: string
  maxParams: number
  covered: ReadonlySet<string>
  lines: string[]
  lineOffset: number
}

type ScriptText = { text: string; kind: ts.ScriptKind; lineOffset: number }

export async function healthProblems(input: HealthInput): Promise<string[]> {
  const findings = await measure(input.root, input.limits, input.compute)
  const allowed = new Set(input.files)
  const lines = findings
    .filter((finding) => allowed.has(finding.path) && overLimit(finding, input.limits))
    .map(healthLine)
  return lines.concat(parameterLines(input, findings)).sort()
}

async function measure(
  root: string,
  limits: QualityLimits,
  compute: ComputeHealth | undefined,
): Promise<HealthFinding[]> {
  const options = {
    root,
    maxCyclomatic: limits.maxCyclomatic,
    maxCognitive: limits.maxCognitive,
    complexity: true as const,
  }
  if (compute === undefined) return (await computeHealth(options)).findings
  return (await compute(options)).findings
}

function overLimit(finding: HealthFinding, limits: QualityLimits): boolean {
  return finding.cyclomatic > limits.maxCyclomatic
    || finding.cognitive > limits.maxCognitive
    || finding.param_count > limits.maxParams
    || finding.line_count > limits.maxLines
}

function healthLine(finding: HealthFinding): string {
  const scores = `cyclomatic ${finding.cyclomatic} cognitive ${finding.cognitive} params ${finding.param_count} lines ${finding.line_count}`
  return `${finding.path}:${finding.line} ${finding.name} ${scores}`
}

function parameterLines(input: HealthInput, findings: readonly HealthFinding[]): string[] {
  const scan: ParamScan = {
    file: "",
    maxParams: input.limits.maxParams,
    covered: coveredParams(findings, input.files, input.limits.maxParams),
    lines: [],
    lineOffset: 0,
  }
  for (const file of input.files) scanFile(input.root, file, scan, input.extractScript)
  return scan.lines
}

function coveredParams(findings: readonly HealthFinding[], files: readonly string[], maxParams: number): Set<string> {
  const allowed = new Set(files)
  const covered = new Set<string>()
  for (const finding of findings) {
    if (allowed.has(finding.path) && finding.param_count > maxParams) covered.add(lineKey(finding.path, finding.line, finding.name))
  }
  return covered
}

function lineKey(file: string, line: number, name: string): string {
  return `${file}\0${line}\0${name}`
}

function scanFile(root: string, file: string, scan: ParamScan, extractScript?: ScriptExtractor): void {
  const text = readSource(path.join(root, file))
  if (text === undefined) return
  const script = loadScript(file, text, extractScript)
  if (script === undefined) return
  scan.file = file
  scan.lineOffset = script.lineOffset
  const source = ts.createSourceFile(file, script.text, ts.ScriptTarget.Latest, true, script.kind)
  walk(source, source, scan)
}

function readSource(absolute: string): string | undefined {
  try {
    return readFileSync(absolute, "utf8")
  } catch (error: unknown) {
    if ((error as { code?: string }).code === "ENOENT") return undefined
    throw error
  }
}

function loadScript(file: string, text: string, extractScript?: ScriptExtractor): ScriptText | undefined {
  const kind = scriptKinds[path.extname(file)]
  if (kind !== undefined) return { text, kind, lineOffset: 0 }
  if (extractScript === undefined) return undefined
  const script = extractScript(file, text)
  if (script === undefined) return undefined
  const extractedKind = scriptKinds[`.${script.lang}`]
  if (extractedKind === undefined) return undefined
  return { text: script.text, kind: extractedKind, lineOffset: text.slice(0, script.offset).split("\n").length - 1 }
}

function walk(node: ts.Node, source: ts.SourceFile, scan: ParamScan): void {
  noteFunction(node, source, scan)
  ts.forEachChild(node, (child) => walk(child, source, scan))
}

function noteFunction(node: ts.Node, source: ts.SourceFile, scan: ParamScan): void {
  if (!isCounted(node)) return
  const count = countParams(node.parameters)
  if (count <= scan.maxParams) return
  const name = functionName(node)
  const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 + scan.lineOffset
  if (scan.covered.has(lineKey(scan.file, line, name))) return
  scan.lines.push(`${scan.file}:${line} ${name} params ${count}`)
}

function isCounted(node: ts.Node): node is Counted {
  return countedKinds.has(node.kind)
}

function countParams(parameters: readonly ts.ParameterDeclaration[]): number {
  return parameters.filter((parameter) => !isThisParam(parameter)).length
}

function isThisParam(parameter: ts.ParameterDeclaration): boolean {
  return ts.isIdentifier(parameter.name) && parameter.name.text === "this"
}

function functionName(node: Counted): string {
  return declaredName(node) ?? boundOrDefault(node) ?? fallbackName(node)
}

function declaredName(node: Counted): string | undefined {
  if (ts.isConstructorDeclaration(node)) return "constructor"
  if (ts.isArrowFunction(node) || node.name === undefined) return undefined
  return propertyText(node.name)
}

function boundOrDefault(node: Counted): string | undefined {
  const parent = logicalParent(node)
  if (parent === undefined) return undefined
  const bound = bindingOf(parent)
  if (bound !== undefined) return bound
  if (ts.isExportAssignment(parent) || hasDefaultModifier(node)) return "default"
  return undefined
}

function fallbackName(node: Counted): string {
  if (hasDefaultModifier(node)) return "default"
  if (ts.isArrowFunction(node)) return "<arrow>"
  return "<anonymous>"
}

function logicalParent(node: ts.Node): ts.Node | undefined {
  const parent = node.parent
  if (parent !== undefined && isWrapper(parent)) return logicalParent(parent)
  return parent
}

function isWrapper(node: ts.Node): boolean {
  return ts.isParenthesizedExpression(node)
    || ts.isAsExpression(node)
    || ts.isSatisfiesExpression(node)
    || ts.isTypeAssertionExpression(node)
}

function bindingOf(node: ts.Node): string | undefined {
  if (ts.isVariableDeclaration(node)) return bindingText(node.name)
  if (ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node)) return propertyText(node.name)
  return undefined
}

function bindingText(name: ts.BindingName): string | undefined {
  if (ts.isIdentifier(name)) return name.text
  return undefined
}

function propertyText(name: ts.PropertyName): string | undefined {
  if (ts.isComputedPropertyName(name)) return undefined
  return name.text
}

function hasDefaultModifier(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) return false
  const modifiers = ts.getModifiers(node)
  if (modifiers === undefined) return false
  return modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)
}
