import { mutantsFromEdits, typescriptMutants, type Mutant, type MutatorInput } from "@bloupdev/ts-recommended"

type ScriptSpan = {
  start: number
  end: number
  script: string
}

type Edit = { start: number; end: number; replacement: string }

export function vueMutants(input: MutatorInput): Mutant[] {
  const span = firstScript(input.source)
  if (span === null) return []
  return mutantsFromEdits(input, wholeFileEdits(input, span))
}

function wholeFileEdits(input: MutatorInput, span: ScriptSpan): Edit[] {
  return typescriptMutants(scriptInput(input, span)).map((mutant) => shiftEdit(mutant, span.start))
}

function scriptInput(input: MutatorInput, span: ScriptSpan): MutatorInput {
  return { root: input.root, atom: input.atom, file: input.file, source: span.script }
}

function shiftEdit(mutant: Mutant, offset: number): Edit {
  return { start: mutant.start + offset, end: mutant.end + offset, replacement: mutant.replacement }
}

function firstScript(source: string): ScriptSpan | null {
  const opening = source.match(/<script\b[^>]*>/)
  if (opening === null || opening.index === undefined) return null
  const start = opening.index + opening[0].length
  const end = source.indexOf("</script>", start)
  if (end === -1) return null
  return { start, end, script: source.slice(start, end) }
}
