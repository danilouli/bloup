import { portBondsInProgram, type Bond } from "@bloupdev/ts-recommended"
import { mapScriptProgram, type SfcScriptInput } from "../sfcScript.ts"

export function vuePortBondsInText(input: SfcScriptInput & { portFolders?: readonly string[] }): Bond[] {
  const bonds = mapScriptProgram(input.root, input.file, input, (opened) =>
    portBondsInProgram({
      checker: opened.program.getTypeChecker(),
      root: input.root,
      atom: input.atom,
      file: input.file,
      source: opened.source,
      offset: input.offset,
      portFolders: input.portFolders,
    }),
  )
  return bonds ?? []
}
