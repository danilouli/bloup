import ts from "typescript"
import type { Bond, SourceSpan } from "../bonds/typing.ts"
import { mutantsFromEdits } from "./typescriptMutator.ts"
import type { Mutant } from "./typing.ts"

type Edit = { start: number; end: number; replacement: string }

export function wiringMutants(input: {
  domain: string
  bonds: readonly Bond[]
  sources: ReadonlyMap<string, string>
}): Mutant[] {
  const byHash = new Map<string, Mutant>()
  for (const bond of input.bonds) {
    const source = input.sources.get(bond.at.file)
    if (source === undefined) continue
    for (const mutant of mutantsFor(input.domain, bond, source)) {
      if (!byHash.has(mutant.sourceHash)) byHash.set(mutant.sourceHash, mutant)
    }
  }
  return [...byHash.values()].sort(byId)
}

function mutantsFor(domain: string, bond: Bond, source: string): Mutant[] {
  return mutantsFromEdits(
    { root: "", atom: domain, file: bond.at.file, source },
    editsFor(bond, source),
  )
}

function editsFor(bond: Bond, source: string): Edit[] {
  switch (bond.kind) {
    case "render":
      return [edit(bond.at, "<!-- -->")]
    case "listen":
      return [edit(bond.at, "")]
    case "call":
    case "port-call":
    case "store-access":
      return callEdits(source, bond.at)
  }
}

function callEdits(source: string, at: SourceSpan): Edit[] {
  const drop = edit(at, "void 0")
  const argument = firstArgument(source, at)
  if (argument === undefined) return [drop]
  return [drop, edit(argument, "undefined")]
}

function edit(span: { start: number; end: number }, replacement: string): Edit {
  return { start: span.start, end: span.end, replacement }
}

function firstArgument(source: string, at: SourceSpan): { start: number; end: number } | undefined {
  const parsed = ts.createSourceFile(at.file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  return argumentAt(parsed, at)
}

function argumentAt(parsed: ts.SourceFile, at: SourceSpan): { start: number; end: number } | undefined {
  let found: { start: number; end: number } | undefined
  const visit = (node: ts.Node): void => {
    if (found !== undefined) return
    if (!isTargetCall(node, parsed, at)) {
      ts.forEachChild(node, visit)
      return
    }
    found = argumentSpan(node, parsed)
  }
  visit(parsed)
  return found
}

function isTargetCall(node: ts.Node, parsed: ts.SourceFile, at: SourceSpan): node is ts.CallExpression {
  return ts.isCallExpression(node) && node.getStart(parsed) === at.start && node.getEnd() === at.end
}

function argumentSpan(node: ts.CallExpression, parsed: ts.SourceFile): { start: number; end: number } | undefined {
  const argument = node.arguments[0]
  if (argument === undefined) return undefined
  return { start: argument.getStart(parsed), end: argument.getEnd() }
}

function byId(left: Mutant, right: Mutant): number {
  if (left.id < right.id) return -1
  if (left.id > right.id) return 1
  return 0
}
