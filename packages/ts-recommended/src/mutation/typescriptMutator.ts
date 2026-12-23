import { createHash } from "node:crypto"
import ts from "typescript"
import type { Mutant, MutatorInput } from "./typing.ts"

export type Edit = { start: number; end: number; replacement: string }
type Mutator = (node: ts.Node, file: ts.SourceFile) => Edit[]

const { SyntaxKind: kind } = ts

const swapPairs: ReadonlyArray<[ts.SyntaxKind, ts.SyntaxKind]> = [
  [kind.GreaterThanToken, kind.GreaterThanEqualsToken],
  [kind.LessThanToken, kind.LessThanEqualsToken],
  [kind.EqualsEqualsEqualsToken, kind.ExclamationEqualsEqualsToken],
  [kind.PlusToken, kind.MinusToken],
  [kind.AsteriskToken, kind.SlashToken],
  [kind.AmpersandAmpersandToken, kind.BarBarToken],
]

const binarySwaps = new Map<ts.SyntaxKind, ts.SyntaxKind>([
  ...swapPairs,
  ...swapPairs.map(([left, right]): [ts.SyntaxKind, ts.SyntaxKind] => [right, left]),
  [kind.PercentToken, kind.AsteriskToken],
])

export function hashText(text: string): string {
  return createHash("sha256").update(text).digest("hex")
}

export function mutantId(file: string, start: number, end: number, replacement: string, sourceHash: string): string {
  return hashText([file, start, end, replacement, sourceHash].join("\u0000"))
}

export function mutantsFromEdits(input: MutatorInput, edits: readonly Edit[]): Mutant[] {
  const byHash = new Map<string, Mutant>()
  for (const edit of edits) {
    const mutated = input.source.slice(0, edit.start) + edit.replacement + input.source.slice(edit.end)
    if (mutated === input.source) continue
    const sourceHash = hashText(mutated)
    if (byHash.has(sourceHash)) continue
    byHash.set(sourceHash, {
      id: mutantId(input.file, edit.start, edit.end, edit.replacement, sourceHash),
      atom: input.atom,
      file: input.file,
      start: edit.start,
      end: edit.end,
      replacement: edit.replacement,
      sourceHash,
    })
  }
  return [...byHash.values()].sort(byMutantId)
}

export function typescriptMutants(input: MutatorInput): Mutant[] {
  return mutantsFromEdits(input, typescriptEdits(input.source))
}

// In source order: the guard's enumerateMutants indexes recorded proofs by this order.
export function typescriptEdits(source: string): Edit[] {
  const file = ts.createSourceFile("main.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  return editsIn(file)
}

function byMutantId(left: Mutant, right: Mutant): number {
  if (left.id < right.id) return -1
  if (left.id > right.id) return 1
  return 0
}

function skipped(node: ts.Node): boolean {
  let current: ts.Node | undefined = node
  while (current) {
    if (ts.isTypeNode(current) || ts.isImportDeclaration(current) || ts.isExportDeclaration(current)) return true
    current = current.parent
  }
  return false
}

function replace(node: ts.Node, file: ts.SourceFile, replacement: string): Edit {
  return { start: node.getStart(file), end: node.end, replacement }
}

const swapOperator: Mutator = (node, file) => {
  if (!ts.isBinaryExpression(node)) return []
  const swapped = binarySwaps.get(node.operatorToken.kind)
  if (swapped === undefined) return []
  return [replace(node.operatorToken, file, ts.tokenToString(swapped) ?? "")]
}

const dropNullish: Mutator = (node, file) => {
  if (!ts.isBinaryExpression(node) || node.operatorToken.kind !== kind.QuestionQuestionToken) return []
  return [replace(node, file, node.left.getText(file))]
}

const flipBoolean: Mutator = (node, file) => {
  if (node.kind === kind.TrueKeyword) return [replace(node, file, "false")]
  if (node.kind === kind.FalseKeyword) return [replace(node, file, "true")]
  return []
}

const bumpInteger: Mutator = (node, file) => {
  if (!ts.isNumericLiteral(node) || !Number.isInteger(Number(node.text))) return []
  return [replace(node, file, String(Number(node.text) + 1))]
}

const swapBranches: Mutator = (node, file) => {
  if (!ts.isConditionalExpression(node)) return []
  const text = `${node.condition.getText(file)} ? ${node.whenFalse.getText(file)} : ${node.whenTrue.getText(file)}`
  return [replace(node, file, text)]
}

const dropNegation: Mutator = (node, file) => {
  if (!ts.isPrefixUnaryExpression(node) || node.operator !== kind.ExclamationToken) return []
  return [replace(node, file, node.operand.getText(file))]
}

const forceCondition: Mutator = (node, file) => {
  if (!ts.isIfStatement(node)) return []
  return [replace(node.expression, file, "true"), replace(node.expression, file, "false")]
}

const removeStatement: Mutator = (node, file) => {
  if (!ts.isExpressionStatement(node) && !ts.isThrowStatement(node)) return []
  return [replace(node, file, ";")]
}

const emptyString: Mutator = (node, file) => {
  if (!ts.isStringLiteral(node) || (ts.isPropertyAssignment(node.parent) && node.parent.name === node)) return []
  return [replace(node, file, node.text === "" ? "\"bloup\"" : "\"\"")]
}

const emptyArray: Mutator = (node, file) => {
  if (!ts.isArrayLiteralExpression(node) || node.elements.length === 0) return []
  return [replace(node, file, "[]")]
}

const mutators: readonly Mutator[] = [
  swapOperator,
  dropNullish,
  flipBoolean,
  bumpInteger,
  swapBranches,
  dropNegation,
  forceCondition,
  removeStatement,
  emptyString,
  emptyArray,
]

function editsIn(file: ts.SourceFile): Edit[] {
  const found: Edit[] = []
  const visit = (node: ts.Node): void => {
    if (!skipped(node)) found.push(...mutators.flatMap((mutator) => mutator(node, file)))
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}
