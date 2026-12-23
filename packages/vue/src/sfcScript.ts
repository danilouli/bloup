import path from "node:path"
import { parse } from "@vue/compiler-sfc"
import {
  cachedVirtualProgram,
  type ScriptExtract,
  type VirtualProgram,
  type VirtualScriptLang,
} from "@bloupdev/ts-recommended"

const languages = ["ts", "tsx", "js", "jsx"] as const

export type SfcScriptLang = VirtualScriptLang

export type SfcScript = { text: string; lang: SfcScriptLang; offset: number }

export type SfcScriptInput = SfcScript & { root: string; atom: string; file: string }

export type ScriptProgram = VirtualProgram

const vueMacroText = [
  "declare function defineProps<Props>(): Props",
  "declare function withDefaults<Props, Defaults extends object>(props: Props, defaults: Defaults): Props & Defaults",
  "declare function defineEmits<Emits>(): Emits",
  "declare function defineExpose<Exposed extends Record<string, unknown>>(exposed: Exposed): void",
  "",
].join("\n")

export function sfcScript(file: string, source: string): SfcScript | undefined {
  const parsed = parse(source, { filename: file })
  if (parsed.errors.length > 0) return undefined
  const block = parsed.descriptor.scriptSetup ?? parsed.descriptor.script
  if (block === null) return undefined
  const lang = block.lang ?? "js"
  if (!isLang(lang)) return undefined
  return { text: block.content, lang, offset: block.loc.start.offset }
}

export function cachedScriptProgram(root: string, file: string, script: SfcScript): ScriptProgram | undefined {
  const macroFile = path.join(".bloup", "vue-macros.d.ts")
  return cachedVirtualProgram({
    root,
    virtualFile: `${file}.${script.lang}`,
    text: script.text,
    lang: script.lang,
    extraFiles: new Map([[macroFile, vueMacroText]]),
  })
}

export function mapScriptProgram<T>(
  root: string,
  file: string,
  script: SfcScript,
  map: (opened: ScriptProgram) => T,
): T | undefined {
  const opened = cachedScriptProgram(root, file, script)
  if (opened === undefined) return undefined
  return map(opened)
}

export function vueScriptExtractor(file: string, text: string): ScriptExtract | undefined {
  if (path.extname(file) !== ".vue") return undefined
  return sfcScript(file, text)
}

export function vueCompiles(source: string, file = "main.vue"): boolean {
  return parse(source, { filename: file }).errors.length === 0
}

function isLang(lang: string): lang is SfcScriptLang {
  return (languages as readonly string[]).includes(lang)
}
