import type { Bond } from "../bonds/typing.ts"
import type { ContentEntry } from "@bloupdev/core"
import { defineTsTrait } from "../defineTsTrait.ts"
import type { MutatorName, TestCommand, TsTrait } from "../typing.ts"
import { baseName, shapeData } from "./shapeData.ts"
import type { AtomExecutionKind } from "./typing.ts"

const nodeUnitTest: TestCommand = {
  command: "node",
  args: ["--experimental-strip-types", "--test"],
  testFile: "unit.test.ts",
}

type FolderOptions<Name extends string> = {
  name: Name
  entry: string
  required: readonly string[]
  files: readonly string[]
  folders: readonly string[]
  executionKind: AtomExecutionKind
  bonds?: (input: { root: string; path: string; content: readonly ContentEntry[] }) => Bond[]
  test?: TestCommand
  mutator?: MutatorName
  coverage?: boolean
}

function hasEntry(content: readonly ContentEntry[], entry: string): boolean {
  return content.some((item) => item.path.type === "file" && baseName(item.path.path) === entry)
}

function folderCheck(spec: FolderOptions<string>): TsTrait["check"] {
  return (input) => {
    const content = input.content as readonly ContentEntry[]
    if (!hasEntry(content, spec.entry)) return [false, { executionKind: spec.executionKind }, [`no ${spec.entry}`]]
    return [
      true,
      shapeData({
        path: input.path.path,
        content,
        entry: spec.entry,
        required: spec.required,
        files: spec.files,
        folders: spec.folders,
        executionKind: spec.executionKind,
        bonds: spec.bonds?.({ root: input.root, path: input.path.path, content }) ?? [],
      }),
    ]
  }
}

function declaredFields(spec: FolderOptions<string>): Pick<TsTrait, "test" | "mutator" | "coverage"> {
  return {
    ...(spec.test === undefined ? {} : { test: spec.test }),
    ...(spec.mutator === undefined ? {} : { mutator: spec.mutator }),
    ...(spec.coverage === undefined ? {} : { coverage: spec.coverage }),
  }
}

export function folderTrait<const Name extends string>(spec: FolderOptions<Name>) {
  return defineTsTrait({
    name: spec.name,
    target: "folder" as const,
    ...declaredFields(spec),
    check: folderCheck(spec),
  } satisfies TsTrait)
}

const logicRequired = ["index.ts", "unit.test.ts"]
const logicFolders = ["internal", "int.test"]

export function logicTrait<const Name extends string>(spec: { name: Name; entry: string; mutator: MutatorName; bonds?: FolderOptions<Name>["bonds"] }) {
  return folderTrait({
    name: spec.name,
    entry: spec.entry,
    required: logicRequired,
    files: [spec.entry, ...logicRequired, "typing.ts"],
    folders: logicFolders,
    executionKind: "logic",
    bonds: spec.bonds,
    test: nodeUnitTest,
    mutator: spec.mutator,
    coverage: true,
  })
}

export function fileTrait<const Name extends string>(spec: { name: Name; suffix: string; executionKind: AtomExecutionKind }) {
  return defineTsTrait({
    name: spec.name,
    target: "file" as const,
    check: ({ path }) =>
      path.path.endsWith(spec.suffix)
        ? [true, { executionKind: spec.executionKind, bonds: [] }]
        : [false, { executionKind: "none", bonds: [] }, [`not a ${spec.name} file`]],
  } satisfies TsTrait)
}
