import ts from "typescript"
import { atomOfFile, listenBond, renderBond, resolveImport, uniqueSorted, type Bond } from "@bloupdev/ts-recommended"

type Attribute = { event: string; start: number; end: number }

type OpenTag = { name: string; start: number; nameEnd: number; attributes: Attribute[] }

export function vueBonds(input: { root: string; atom: string; source: string }): Bond[] {
  const bounds = templateBounds(input.source)
  if (bounds === undefined) return []
  const imports = valueImports(scriptSetup(input.source) ?? "")
  const file = `${input.atom}/main.vue`
  const bonds: Bond[] = []
  for (const tag of openTags(input.source, bounds.from, bounds.to)) {
    const specifier = specifierFor(tag.name, imports)
    if (specifier === undefined) continue
    const to = childAtom(input.root, file, specifier)
    if (to === undefined) continue
    const at = { file, start: tag.start, end: tag.nameEnd }
    bonds.push(renderBond({ from: input.atom, to, at }))
    for (const attribute of tag.attributes) {
      bonds.push(listenBond({
        from: input.atom,
        to,
        event: attribute.event,
        at: { file, start: attribute.start, end: attribute.end },
      }))
    }
  }
  return uniqueSorted(bonds)
}

export function renderedComponents(source: string): { name: string; imported: boolean }[] {
  const bounds = templateBounds(source)
  if (bounds === undefined) return []
  const imports = valueImports(scriptSetup(source) ?? "")
  const seen = new Set<string>()
  const found: { name: string; imported: boolean }[] = []
  for (const tag of openTags(source, bounds.from, bounds.to)) {
    if (!/^[A-Z]/.test(tag.name) || seen.has(tag.name)) continue
    seen.add(tag.name)
    found.push({ name: tag.name, imported: specifierFor(tag.name, imports) !== undefined })
  }
  return found
}

function childAtom(root: string, fromFile: string, specifier: string): string | undefined {
  const resolved = resolveImport(root, fromFile, specifier)
  if (resolved === undefined) return undefined
  return atomOfFile(root, resolved)
}

function scriptSetup(source: string): string | undefined {
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/g
  for (const match of source.matchAll(re)) {
    if (/\bsetup\b/.test(match[1] ?? "")) return match[2]
  }
  return undefined
}

function valueImports(script: string): Map<string, string> {
  const source = ts.createSourceFile("script.ts", script, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const imports = new Map<string, string>()
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || statement.importClause === undefined || statement.importClause.isTypeOnly) continue
    if (!ts.isStringLiteral(statement.moduleSpecifier)) continue
    rememberImports(imports, statement.importClause, statement.moduleSpecifier.text)
  }
  return imports
}

function rememberImports(imports: Map<string, string>, clause: ts.ImportClause, specifier: string): void {
  if (clause.name !== undefined) imports.set(clause.name.text, specifier)
  const named = clause.namedBindings
  if (named === undefined) return
  if (ts.isNamespaceImport(named)) {
    imports.set(named.name.text, specifier)
    return
  }
  for (const element of named.elements) {
    if (!element.isTypeOnly) imports.set(element.name.text, specifier)
  }
}

function specifierFor(tag: string, imports: Map<string, string>): string | undefined {
  const exact = imports.get(tag)
  if (exact !== undefined) return exact
  if (!tag.includes("-")) return undefined
  for (const [name, specifier] of imports) {
    if (kebab(name) === tag) return specifier
  }
  return undefined
}

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter, offset) => (offset === 0 ? letter.toLowerCase() : `-${letter.toLowerCase()}`))
}

function templateBounds(source: string): { from: number; to: number } | undefined {
  const open = /<template\b[^>]*>/.exec(source)
  if (open === null) return undefined
  let depth = 1
  let index = open.index + open[0].length
  const from = index
  while (index < source.length) {
    if (source.startsWith("<!--", index)) {
      const end = source.indexOf("-->", index + 4)
      index = end === -1 ? source.length : end + 3
      continue
    }
    if (elementAt(source, index, "template", false)) {
      depth += 1
      index += "<template".length
      continue
    }
    if (elementAt(source, index, "template", true)) {
      depth -= 1
      if (depth === 0) return { from, to: index }
      index += "</template".length
      continue
    }
    index += 1
  }
  return undefined
}

function elementAt(source: string, index: number, name: string, closing: boolean): boolean {
  const token = `${closing ? "</" : "<"}${name}`
  if (!source.startsWith(token, index)) return false
  return boundary(source[index + token.length], !closing)
}

function boundary(next: string | undefined, allowSlash: boolean): boolean {
  if (next === undefined) return true
  return /\s/.test(next) || next === ">" || (allowSlash && next === "/")
}

function openTags(source: string, from: number, to: number): OpenTag[] {
  const tags: OpenTag[] = []
  let index = from
  while (index < to) {
    if (source.startsWith("<!--", index)) {
      const end = source.indexOf("-->", index + 4)
      index = end === -1 || end >= to ? to : end + 3
      continue
    }
    if (source[index] === "<" && source[index + 1] !== "/" && source[index + 1] !== "!") {
      const read = readOpenTag(source, index, to)
      if (read !== undefined) {
        tags.push(read.tag)
        index = read.next
        continue
      }
    }
    index += 1
  }
  return tags
}

function readOpenTag(source: string, start: number, limit: number): { tag: OpenTag; next: number } | undefined {
  let index = start + 1
  const nameStart = index
  while (index < limit && /[A-Za-z0-9_:-]/.test(source[index] ?? "")) index += 1
  if (index === nameStart) return undefined
  const name = source.slice(nameStart, index)
  const attributes: Attribute[] = []
  while (index < limit) {
    while (index < limit && /\s/.test(source[index] ?? "")) index += 1
    if (source.startsWith("/>", index)) return done(name, start, nameStart, attributes, index + 2)
    if (source[index] === ">") return done(name, start, nameStart, attributes, index + 1)
    const attribute = readAttribute(source, index, limit)
    if (attribute === undefined) return undefined
    if (attribute.event !== undefined) attributes.push(attribute.event)
    index = attribute.next
  }
  return undefined
}

function done(name: string, start: number, nameStart: number, attributes: Attribute[], next: number): { tag: OpenTag; next: number } {
  return { tag: { name, start, nameEnd: nameStart + name.length, attributes }, next }
}

function readAttribute(source: string, start: number, limit: number): { event?: Attribute; next: number } | undefined {
  let index = start
  while (index < limit && /[^\s=/>]/.test(source[index] ?? "")) index += 1
  if (index === start) return undefined
  const rawName = source.slice(start, index)
  while (index < limit && /\s/.test(source[index] ?? "")) index += 1
  if (source[index] === "=") index = attributeValue(source, index + 1, limit)
  const eventName = rawName.startsWith("@") ? rawName.slice(1).split(".")[0] : undefined
  if (eventName === undefined || eventName === "") return { next: index }
  return { event: { event: eventName, start, end: index }, next: index }
}

function attributeValue(source: string, start: number, limit: number): number {
  let index = start
  while (index < limit && /\s/.test(source[index] ?? "")) index += 1
  const quote = source[index]
  if (quote === "\"" || quote === "'") {
    const end = source.indexOf(quote, index + 1)
    return end === -1 ? limit : end + 1
  }
  while (index < limit && /[^\s>]/.test(source[index] ?? "")) index += 1
  return index
}
