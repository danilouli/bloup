import type { CheckTrait, ContentEntry, Json } from "@bloupdev/core"
import { uniqueSorted } from "../bonds/callBonds.ts"
import type { Bond } from "../bonds/typing.ts"
import { defineTsTrait } from "../defineTsTrait.ts"
import { baseName } from "./shapeData.ts"

export type DomainData = {
  atoms: string[]
  files: string[]
  folders: string[]
  missing: string[]
  unexpected: string[]
  bonds: Bond[]
}

export type DomainTraitOptions = {
  fileTraits?: readonly string[]
  folderTraits?: readonly string[]
}

const defaultFileTraits = ["types", "constants"]
const defaultFolderTraits = ["function", "domain"]
const allowedFiles = new Set(["index.ts", "int.test.ts", "scenarios.yml"])
const supportFolders = new Set(["int.test", "domains"])
const required = ["index.ts", "int.test.ts"]

function splitContent(content: readonly ContentEntry[]): { files: string[]; folders: string[] } {
  const files: string[] = []
  const folders: string[] = []
  for (const entry of content) {
    const names = entry.path.type === "file" ? files : folders
    names.push(baseName(entry.path.path))
  }
  return { files, folders }
}

function failedData(files: string[], folders: string[]): DomainData {
  return { atoms: [], files, folders, missing: required.filter((name) => !files.includes(name)), unexpected: [], bonds: [] }
}

function holdProblems(path: string, files: readonly string[]): string[] {
  const problems: string[] = []
  if (path.split("/").at(-2) !== "domains") problems.push(`folder is not directly under a domains/ folder: ${path}`)
  if (!files.includes("index.ts")) problems.push("missing index.ts")
  return problems
}

function listedBonds(data: Json): Bond[] {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return []
  return Array.isArray(data.bonds) ? data.bonds as Bond[] : []
}

function byFrom(left: Bond, right: Bond): number {
  if (left.from === right.from) return 0
  return left.from < right.from ? -1 : 1
}

function orderedBonds(bonds: readonly Bond[]): Bond[] {
  return uniqueSorted(bonds).sort(byFrom)
}

async function childBonds(checkTrait: CheckTrait, traits: readonly string[], path: string): Promise<Bond[] | undefined> {
  for (const traitName of traits) {
    const result = await checkTrait(traitName, path)
    if (result?.[0] !== true) continue
    return traitName === "domain" ? [] : listedBonds(result[1])
  }
  return undefined
}

async function classify(
  content: readonly ContentEntry[],
  checkTrait: CheckTrait,
  fileTraits: readonly string[],
  folderTraits: readonly string[],
): Promise<Pick<DomainData, "atoms" | "unexpected" | "bonds">> {
  const atoms: string[] = []
  const unexpected: string[] = []
  const bonds: Bond[] = []
  for (const entry of content) {
    const name = baseName(entry.path.path)
    if (entry.path.type === "folder" && supportFolders.has(name)) continue
    const traits = entry.path.type === "file" ? fileTraits : folderTraits
    const found = await childBonds(checkTrait, traits, entry.path.path)
    if (found === undefined) {
      if (entry.path.type === "folder" || !allowedFiles.has(name)) unexpected.push(name)
      continue
    }
    atoms.push(entry.path.path)
    bonds.push(...found)
  }
  return { atoms, unexpected, bonds: orderedBonds(bonds) }
}

export function createDomainTrait(options?: DomainTraitOptions) {
  const fileTraits = options?.fileTraits ?? defaultFileTraits
  const folderTraits = options?.folderTraits ?? defaultFolderTraits
  return defineTsTrait({
    name: "domain" as const,
    target: "folder" as const,
    test: {
      command: "node",
      args: ["--experimental-strip-types", "--test"],
      testFile: "int.test.ts",
    },
    async check({ path, content, checkTrait }) {
      const { files, folders } = splitContent(content)
      const problems = holdProblems(path.path, files)
      if (problems.length > 0) return [false, failedData(files, folders), problems]
      const found = await classify(content, checkTrait, fileTraits, folderTraits)
      const missing = required.filter((name) => !files.includes(name))
      return [true, { atoms: found.atoms, files, folders, missing, unexpected: found.unexpected, bonds: found.bonds }]
    },
  })
}

const domainTrait = createDomainTrait()

export default domainTrait
