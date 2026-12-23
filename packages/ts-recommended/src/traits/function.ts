import type { ContentEntry } from "@bloupdev/core"
import { callBonds } from "../bonds/callBonds.ts"
import { portBonds } from "../bonds/portBonds.ts"
import type { Bond } from "../bonds/typing.ts"
import { logicTrait } from "./defineShape.ts"

export type ExtraBondsCollector = (input: {
  root: string
  path: string
  content: readonly ContentEntry[]
}) => Bond[]

export function createFunctionTrait(options?: {
  portFolders?: readonly string[]
  extraBonds?: readonly ExtraBondsCollector[]
}) {
  return logicTrait({
    name: "function",
    entry: "main.ts",
    mutator: "typescript",
    bonds: ({ root, path, content }) => [
      ...callBonds({ root, atom: path, content }),
      ...portBonds({ root, atom: path, content, portFolders: options?.portFolders }),
      ...(options?.extraBonds ?? []).flatMap((collect) => collect({ root, path, content })),
    ],
  })
}

export default createFunctionTrait()
