import path from "node:path"
import ts from "typescript"
import { hashText } from "../mutation/typescriptMutator.ts"

const programs = new Map<string, ts.Program | undefined>()
const virtualPrograms = new Map<string, VirtualProgram | undefined>()
// Every program parses the same disk files; sharing them keeps one AST per file text, not one per program.
const parsedFiles = new Map<string, ts.SourceFile>()

export type VirtualScriptLang = "ts" | "tsx" | "js" | "jsx"

export type VirtualProgram = { program: ts.Program; source: ts.SourceFile }

export function cachedProgram(root: string): ts.Program | undefined {
  const key = path.resolve(root)
  if (programs.has(key)) return programs.get(key)
  const program = loadProgram(key)
  programs.set(key, program)
  return program
}

export function cachedVirtualProgram(input: {
  root: string
  virtualFile: string
  text: string
  lang: VirtualScriptLang
  extraFiles?: ReadonlyMap<string, string>
}): VirtualProgram | undefined {
  const resolvedRoot = path.resolve(input.root)
  const scriptFile = path.resolve(resolvedRoot, input.virtualFile)
  const extrasKey = extraKey(input.extraFiles)
  const key = `${resolvedRoot}\0${scriptFile}\0${input.lang}\0${hashText(input.text)}\0${extrasKey}`
  if (virtualPrograms.has(key)) return virtualPrograms.get(key)
  const opened = openVirtualProgram(resolvedRoot, scriptFile, input.text, input.lang, input.extraFiles)
  virtualPrograms.set(key, opened)
  return opened
}

export function sourceFile(program: ts.Program, root: string, file: string): ts.SourceFile | undefined {
  const absolute = path.resolve(root, file)
  const slash = absolute.split(path.sep).join("/")
  const direct = program.getSourceFile(absolute) ?? program.getSourceFile(slash)
  if (direct !== undefined) return direct
  const wanted = file.split(path.sep).join("/")
  return program.getSourceFiles().find((candidate) => relativePosix(root, candidate.fileName) === wanted)
}

export function relativePosix(root: string, fileName: string): string | undefined {
  const relative = path.relative(path.resolve(root), path.resolve(root, fileName))
  if (relative.startsWith("..") || path.isAbsolute(relative)) return undefined
  return relative.split(path.sep).join("/")
}

function extraKey(extraFiles: ReadonlyMap<string, string> | undefined): string {
  if (extraFiles === undefined || extraFiles.size === 0) return ""
  return [...extraFiles.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([file, text]) => `${file}:${hashText(text)}`)
    .join("|")
}

function loadProgram(root: string): ts.Program | undefined {
  const config = readConfig(root)
  if (config === undefined) return undefined
  return ts.createProgram({ rootNames: config.fileNames, options: config.options, host: sharedHost(config.options) })
}

function languageKey(language: ts.ScriptTarget | ts.CreateSourceFileOptions): string {
  return typeof language === "object" ? `${language.languageVersion}:${String(language.impliedNodeFormat)}` : String(language)
}

function sharedHost(options: ts.CompilerOptions): ts.CompilerHost {
  const host = ts.createCompilerHost(options, true)
  const parse = host.getSourceFile.bind(host)
  host.getSourceFile = (fileName, language, onError, shouldCreate) => {
    const text = host.readFile(fileName)
    if (text === undefined) return parse(fileName, language, onError, shouldCreate)
    const key = `${path.resolve(fileName)}\0${languageKey(language)}\0${hashText(text)}`
    const cached = parsedFiles.get(key)
    if (cached !== undefined) return cached
    const source = ts.createSourceFile(fileName, text, language, true)
    parsedFiles.set(key, source)
    return source
  }
  return host
}

function openVirtualProgram(
  root: string,
  scriptFile: string,
  text: string,
  lang: VirtualScriptLang,
  extraFiles?: ReadonlyMap<string, string>,
): VirtualProgram | undefined {
  const config = readConfig(root)
  if (config === undefined) return undefined
  const options = withLang(config.options, lang)
  const files = new Map<string, string>([[scriptFile, text]])
  const extraNames: string[] = []
  if (extraFiles !== undefined) {
    for (const [file, body] of extraFiles) {
      const resolved = path.resolve(root, file)
      files.set(resolved, body)
      extraNames.push(resolved)
    }
  }
  const program = ts.createProgram({
    rootNames: [...config.fileNames, scriptFile, ...extraNames],
    options,
    host: virtualHost(options, files),
  })
  const source = sourceByPath(program, scriptFile)
  if (source === undefined) return undefined
  return { program, source }
}

function readConfig(root: string): { fileNames: string[]; options: ts.CompilerOptions } | undefined {
  const configPath = ts.findConfigFile(root, ts.sys.fileExists, "tsconfig.json")
  if (configPath === undefined || relativePosix(root, configPath) === undefined) return undefined
  const read = ts.readConfigFile(configPath, ts.sys.readFile)
  if (read.error !== undefined) return undefined
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, path.dirname(configPath))
  return { fileNames: parsed.fileNames, options: parsed.options }
}

function withLang(options: ts.CompilerOptions, lang: VirtualScriptLang): ts.CompilerOptions {
  const next = { ...options }
  if (lang === "js" || lang === "jsx") next.allowJs = true
  if (lang === "jsx" || lang === "tsx") next.jsx ??= ts.JsxEmit.Preserve
  return next
}

function sourceByPath(program: ts.Program, fileName: string): ts.SourceFile | undefined {
  const direct = program.getSourceFile(fileName)
  if (direct !== undefined) return direct
  const wanted = path.resolve(fileName)
  return program.getSourceFiles().find((candidate) => path.resolve(candidate.fileName) === wanted)
}

function virtualHost(options: ts.CompilerOptions, files: ReadonlyMap<string, string>): ts.CompilerHost {
  const host = sharedHost(options)
  const textOf = textLookup(files)
  const parents = new Set([...files.keys()].map((file) => path.resolve(path.dirname(file))))
  const fileExists = host.fileExists.bind(host)
  const readFile = host.readFile.bind(host)
  const knownDirectory = host.directoryExists?.bind(host)
  const knownRealpath = host.realpath?.bind(host)
  host.fileExists = (fileName) => textOf(fileName) !== undefined || fileExists(fileName)
  host.readFile = (fileName) => textOf(fileName) ?? readFile(fileName)
  host.directoryExists = (directoryName) => parents.has(path.resolve(directoryName)) || knownDirectory?.(directoryName) === true
  host.writeFile = () => undefined
  if (knownRealpath !== undefined) {
    host.realpath = (fileName) => textOf(fileName) === undefined ? knownRealpath(fileName) : fileName
  }
  return host
}

function textLookup(files: ReadonlyMap<string, string>): (fileName: string) => string | undefined {
  const byPath = new Map<string, string>()
  for (const [file, text] of files) byPath.set(path.resolve(file), text)
  return (fileName) => byPath.get(path.resolve(fileName))
}
