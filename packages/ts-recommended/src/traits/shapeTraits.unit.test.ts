import assert from "node:assert/strict"
import { test } from "node:test"
import type { ContentEntry, FilePath, FolderPath } from "@bloupdev/core"
import { writeProject } from "../testing/writeProject.ts"
import { shapeTraits, type ShapeData } from "../index.ts"
import type { TsTrait } from "../typing.ts"
import constantsTrait from "./constants.ts"
import functionTrait from "./function.ts"
import { shapeData } from "./shapeData.ts"
import traits from "./index.ts"
import typesTrait from "./types.ts"

const listed: readonly TsTrait[] = shapeTraits

function shapeName(name: "function" | "types" | "constants" | "domain") {
  return name
}

function childFile(folder: string, name: string): ContentEntry {
  return { path: { path: `${folder}/${name}`, type: "file" }, text: "" }
}

function sourceFile(folder: string, name: string, text: string): ContentEntry {
  return { path: { path: `${folder}/${name}`, type: "file" }, text }
}

function childFolder(folder: string, name: string): ContentEntry {
  return { path: { path: `${folder}/${name}`, type: "folder" } }
}

function folderInput(folder: string, content: ContentEntry[], root = process.cwd()) {
  const path: FolderPath = { path: folder, type: "folder" }
  return { path, content, root, checkTrait: async () => undefined }
}

function fileInput(filePath: string) {
  const path: FilePath = { path: filePath, type: "file" }
  const content = [{ path, text: "" }] as [{ path: FilePath; text: string }]
  return { path, content, root: process.cwd(), checkTrait: async () => undefined }
}

function heldData(result: readonly [boolean, ...unknown[]]): ShapeData {
  assert.equal(result[0], true)
  return result[1] as ShapeData
}

const fixtureConfig = JSON.stringify({
  compilerOptions: {
    strict: true,
    target: "ESNext",
    module: "ESNext",
    moduleResolution: "Bundler",
    noEmit: true,
    skipLibCheck: true,
  },
  include: ["**/*.ts"],
})

test("the pure TS traits keep literal names in run order", () => {
  assert.equal(listed, traits)
  assert.deepEqual(shapeTraits.map((trait) => shapeName(trait.name)), [
    "function",
    "types",
    "constants",
    "domain",
  ])
  assert.equal(functionTrait.target, "folder")
  assert.equal(typesTrait.target, "file")
  assert.equal(constantsTrait.target, "file")
})

test("function declares unit test command, typescript mutator, and coverage", () => {
  assert.deepEqual(functionTrait.test, {
    command: "node",
    args: ["--experimental-strip-types", "--test"],
    testFile: "unit.test.ts",
  })
  assert.equal(functionTrait.mutator, "typescript")
  assert.equal(functionTrait.coverage, true)
})

test("types and constants declare no test, mutator, or coverage", () => {
  for (const trait of [typesTrait, constantsTrait]) {
    assert.equal(Object.hasOwn(trait, "test"), false)
    assert.equal(Object.hasOwn(trait, "mutator"), false)
    assert.equal(Object.hasOwn(trait, "coverage"), false)
  }
})

test("shapeData records direct names, missing required names, and names outside the allowed set", () => {
  const data = shapeData({
    path: "atom",
    content: [childFile("atom", "main.ts"), childFile("atom", "index.ts"), childFolder("atom", "notes")],
    entry: "main.ts",
    required: ["index.ts", "unit.test.ts"],
    files: [],
    folders: ["internal"],
    executionKind: "logic",
    bonds: [],
  })
  assert.equal(data.entry, "atom/main.ts")
  assert.deepEqual(data.files, ["main.ts", "index.ts"])
  assert.deepEqual(data.folders, ["notes"])
  assert.deepEqual(data.missing, ["unit.test.ts"])
  assert.deepEqual(data.unexpected, ["notes"])
  assert.equal(data.executionKind, "logic")
  assert.deepEqual(data.bonds, [])
})

test("a folder with main.ts and missing required files still holds function", async () => {
  const folder = "src/bare"
  const result = await functionTrait.check(folderInput(folder, [childFile(folder, "main.ts")]))
  assert.deepEqual(heldData(result), {
    entry: `${folder}/main.ts`,
    files: ["main.ts"],
    folders: [],
    missing: ["index.ts", "unit.test.ts"],
    unexpected: [],
    executionKind: "logic",
    bonds: [],
  })
})

test("a direct helpers.ts is unexpected and internal and int.test are not", async () => {
  const folder = "src/fn"
  const result = await functionTrait.check(folderInput(folder, [
    childFile(folder, "main.ts"),
    childFile(folder, "index.ts"),
    childFile(folder, "unit.test.ts"),
    childFile(folder, "helpers.ts"),
    childFolder(folder, "internal"),
    childFolder(folder, "int.test"),
    childFolder(folder, "notes"),
  ]))
  const data = heldData(result)
  assert.deepEqual(data.unexpected, ["helpers.ts", "notes"])
  assert.deepEqual(data.missing, [])
})

test("function does not hold without main.ts", async () => {
  const folder = "src/empty"
  const result = await functionTrait.check(folderInput(folder, [childFile(folder, "index.ts")]))
  assert.deepEqual(result, [false, { executionKind: "logic" }, ["no main.ts"]])
})

test("function metadata appends a port-call bond after call bonds", async (t) => {
  const folder = "packages/app/src/domains/usage"
  const target = "packages/zzz/src/domains/target"
  const port = "packages/core/domain/src/domains/rounds/typing.ts"
  const text = [
    'import { ping } from "../../../../zzz/src/domains/target/main.ts"',
    'import type { Rounds } from "../../../../core/domain/src/domains/rounds/typing.ts"',
    "export function make(rounds: Rounds): void {",
    "  ping()",
    '  rounds.castVote("a")',
    "}",
    "",
  ].join("\n")
  const root = writeProject(t, {
    "tsconfig.json": fixtureConfig,
    [`${target}/main.ts`]: "export function ping(): void {}\n",
    [port]: "export interface Rounds {\n  castVote(roundId: string): void\n}\n",
    [`${folder}/main.ts`]: text,
  })
  const data = heldData(await functionTrait.check({
    path: { path: folder, type: "folder" },
    content: [sourceFile(folder, "main.ts", text), childFile(folder, "index.ts"), childFile(folder, "unit.test.ts")],
    root,
    checkTrait: async () => undefined,
  }))
  assert.deepEqual(data.bonds.map((bond) => ({ kind: bond.kind, to: bond.to })), [
    { kind: "call", to: target },
    { kind: "port-call", to: port },
  ])
  assert.deepEqual(data.bonds[1]?.metadata, { member: "castVote" })
})

test("types and constants hold only on their suffixes", async () => {
  const typeFile = "src/domains/demo/error.type.ts"
  const constFile = "src/domains/demo/limits.const.ts"
  assert.deepEqual(await typesTrait.check(fileInput(typeFile)), [true, { executionKind: "none", bonds: [] }])
  assert.deepEqual(await constantsTrait.check(fileInput(typeFile)), [false, { executionKind: "none", bonds: [] }, ["not a constants file"]])
  assert.deepEqual(await constantsTrait.check(fileInput(constFile)), [true, { executionKind: "data", bonds: [] }])
  assert.deepEqual(await typesTrait.check(fileInput(constFile)), [false, { executionKind: "none", bonds: [] }, ["not a types file"]])
  assert.deepEqual(await typesTrait.check(fileInput("src/domains/demo/type.ts")), [false, { executionKind: "none", bonds: [] }, ["not a types file"]])
})
