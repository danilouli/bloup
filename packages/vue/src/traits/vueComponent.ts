import type { ContentEntry } from "@bloupdev/core"
import {
  callBonds,
  callBondsInText,
  createFunctionTrait,
  logicTrait,
  portBonds,
  uniqueSorted,
  type Bond,
} from "@bloupdev/ts-recommended"
import { storeBonds, storeBondsInText } from "../bonds/storeBonds.ts"
import { vueBonds } from "../bonds/vueBonds.ts"
import { vuePortBondsInText } from "../bonds/vuePortBonds.ts"
import { sfcScript } from "../sfcScript.ts"

function componentBonds(input: {
  root: string
  path: string
  content: readonly ContentEntry[]
  portFolders?: readonly string[]
}): Bond[] {
  const bonds = [
    ...callBonds({ root: input.root, atom: input.path, content: input.content }),
    ...storeBonds({ root: input.root, atom: input.path, content: input.content }),
  ]
  for (const entry of input.content) {
    if (entry.path.type !== "file" || !("text" in entry) || !entry.path.path.endsWith(".vue")) continue
    bonds.push(...vueScriptBonds(input.root, input.path, entry.path.path, entry.text, input.portFolders))
    bonds.push(...vueBonds({ root: input.root, atom: input.path, source: entry.text }))
  }
  return [...uniqueSorted(bonds), ...portBonds({ root: input.root, atom: input.path, content: input.content, portFolders: input.portFolders })]
}

function vueScriptBonds(
  root: string,
  atom: string,
  file: string,
  text: string,
  portFolders?: readonly string[],
): Bond[] {
  const script = sfcScript(file, text)
  if (script === undefined) return []
  const scan = { root, atom, file, text: script.text, lang: script.lang, offset: script.offset }
  return [
    ...callBondsInText(scan),
    ...storeBondsInText(scan),
    ...vuePortBondsInText({ ...scan, portFolders }),
  ]
}

export function createVueComponentTrait(options?: { portFolders?: readonly string[] }) {
  return logicTrait({
    name: "vue-component",
    entry: "main.vue",
    mutator: "vue",
    bonds: ({ root, path, content }) => componentBonds({ root, path, content, portFolders: options?.portFolders }),
  })
}

export function createVueFunctionTrait(options?: { portFolders?: readonly string[] }) {
  return createFunctionTrait({
    portFolders: options?.portFolders,
    extraBonds: [({ root, path, content }) => storeBonds({ root, atom: path, content })],
  })
}

export const vueComponentTrait = createVueComponentTrait()
export const vueFunctionTrait = createVueFunctionTrait()

export default vueComponentTrait
