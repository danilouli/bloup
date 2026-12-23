import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { buildImportGraph, packageDirOf, unionImportGraphs, valuePackageImports, workspacePackageName } from "./main.ts"

function write(root: string, relative: string, text: string): void {
  const absolute = path.join(root, relative)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, text)
}

function repo(t: import("node:test").TestContext, files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-import-graph-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  write(root, "package.json", JSON.stringify({
    workspaces: ["packages/core/extensions", "packages/capabilities/*", "packages/libs/*"],
  }))
  for (const [relative, text] of Object.entries(files)) write(root, relative, text)
  return root
}

const extensionsPkg = JSON.stringify({ name: "@bloup/core-extensions", type: "module", exports: { ".": "./src/index.ts" } })
const cloudPkg = JSON.stringify({ name: "@bloup/cloud", type: "module", exports: { ".": "./src/index.ts" } })
const storePkg = JSON.stringify({ name: "@bloup/store", type: "module", exports: { ".": "./src/index.ts" } })

test("a barrel import marks only the atoms actually used", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": [
      "export { foo } from \"./domains/ext/foo/index.ts\"",
      "export { bar } from \"./domains/ext/bar/index.ts\"",
      "",
    ].join("\n"),
    "packages/core/extensions/src/domains/ext/foo/index.ts": "export { foo } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/foo/main.ts": "export function foo(): number { return 1 }\n",
    "packages/core/extensions/src/domains/ext/bar/index.ts": "export { bar } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/bar/main.ts": "export function bar(): number { return 2 }\n",
    "packages/core/extensions/src/domains/ext/foo/unit.test.ts": "export {}\n",
    "packages/core/extensions/src/domains/ext/foo/typing.d.ts": "export {}\n",
    "packages/core/extensions/src/readme.md": "# ext\n",
    "packages/core/extensions/node_modules/fake/index.ts": "export const leak = 1\n",
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import { foo } from \"@bloup/core-extensions\"",
      "export function putObject(): number { return foo() }",
      "",
    ].join("\n"),
  })
  const graph = buildImportGraph(root)
  const importer = "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts"
  assert.deepEqual([...graph.usedAtoms(importer)].sort(), [
    "packages/core/extensions/src/domains/ext/foo/main.ts",
  ])
  assert.ok(!graph.usedAtoms(importer).includes("packages/core/extensions/src/domains/ext/bar/main.ts"))
  assert.ok(graph.sourceFiles().every((file) => file.endsWith(".ts")))
  assert.ok(!graph.sourceFiles().some((file) => file.includes("node_modules")))
  assert.equal(packageDirOf(root, importer), "packages/capabilities/cloud")
  assert.equal(packageDirOf(root, "packages/capabilities/cloud"), "packages/capabilities/cloud")
})

test("import type and export type edges are not runtime edges", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": "export type { Token } from \"./domains/ext/token.type.ts\"\nexport { live } from \"./domains/ext/live/index.ts\"\n",
    "packages/core/extensions/src/domains/ext/token.type.ts": "export type Token = string\n",
    "packages/core/extensions/src/domains/ext/live/index.ts": "export { live } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/live/main.ts": "export function live(): boolean { return true }\n",
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import type { Token } from \"@bloup/core-extensions\"",
      "import { live } from \"@bloup/core-extensions\"",
      "export function putObject(token: Token): boolean { return live() }",
      "",
    ].join("\n"),
    "packages/libs/store/package.json": storePkg,
    "packages/libs/store/src/index.ts": "export type { Row } from \"./domains/store/row.type.ts\"\n",
    "packages/libs/store/src/domains/store/row.type.ts": "export type Row = { id: string }\n",
  })
  const graph = buildImportGraph(root)
  const importer = "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts"
  assert.deepEqual([...graph.usedAtoms(importer)].sort(), [
    "packages/core/extensions/src/domains/ext/live/main.ts",
  ])
  assert.ok(!graph.usedAtoms(importer).includes("packages/core/extensions/src/domains/ext/token.type.ts"))
})

test("the graph is the union of the base branch and the pull request head", (t) => {
  const shared = {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": "export { foo } from \"./domains/ext/foo/index.ts\"\n",
    "packages/core/extensions/src/domains/ext/foo/index.ts": "export { foo } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/foo/main.ts": "export function foo(): number { return 1 }\n",
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
  }
  const base = repo(t, {
    ...shared,
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import { foo } from \"@bloup/core-extensions\"",
      "export function putObject(): number { return foo() }",
      "",
    ].join("\n"),
  })
  const head = repo(t, {
    ...shared,
    "packages/core/extensions/src/index.ts": [
      "export { foo } from \"./domains/ext/foo/index.ts\"",
      "export { bar } from \"./domains/ext/bar/index.ts\"",
      "",
    ].join("\n"),
    "packages/core/extensions/src/domains/ext/bar/index.ts": "export { bar } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/bar/main.ts": "export function bar(): number { return 2 }\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import { bar } from \"@bloup/core-extensions\"",
      "export function putObject(): number { return bar() }",
      "",
    ].join("\n"),
  })
  const union = unionImportGraphs(buildImportGraph(base), buildImportGraph(head))
  const importer = "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts"
  assert.deepEqual([...union.usedAtoms(importer)].sort(), [
    "packages/core/extensions/src/domains/ext/bar/main.ts",
    "packages/core/extensions/src/domains/ext/foo/main.ts",
  ])
  assert.ok(union.sourceFiles().includes("packages/core/extensions/src/domains/ext/bar/main.ts"))
  assert.ok(union.sourceFiles().includes("packages/core/extensions/src/domains/ext/foo/main.ts"))
  assert.ok(union.sourceFiles().length >= 2)
})

test("workspace package names require a scope and name", () => {
  assert.equal(workspacePackageName("@bloup/core-extensions"), "@bloup/core-extensions")
  assert.equal(workspacePackageName("@bloup"), undefined)
  assert.equal(workspacePackageName("lodash"), undefined)
})

test("a package subpath export resolves through the exports map", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": JSON.stringify({
      name: "@bloup/core-extensions",
      type: "module",
      exports: { ".": "./src/index.ts", "./boot": "./src/boot.ts" },
    }),
    "packages/core/extensions/src/index.ts": "export { live } from \"./domains/ext/live/index.ts\"\n",
    "packages/core/extensions/src/boot.ts": "export function boot(): string { return \"boot\" }\n",
    "packages/core/extensions/src/domains/ext/live/index.ts": "export { live } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/live/main.ts": "export function live(): boolean { return true }\n",
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import { boot } from \"@bloup/core-extensions/boot\"",
      "export function putObject(): string { return boot() }",
      "",
    ].join("\n"),
  })
  const graph = buildImportGraph(root)
  assert.deepEqual(
    graph.usedAtoms("packages/capabilities/cloud/src/domains/cloud/putObject/main.ts"),
    ["packages/core/extensions/src/boot.ts"],
  )
})

test("a multi-name re-export resolves a name that is not listed first", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts":
      "export { foo, bar } from \"./domains/ext/pair/index.ts\"\n",
    "packages/core/extensions/src/domains/ext/pair/index.ts": "export { foo, bar } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/pair/main.ts": [
      "export function foo(): number { return 1 }",
      "export function bar(): number { return 2 }",
      "",
    ].join("\n"),
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import { bar } from \"@bloup/core-extensions\"",
      "export function putObject(): number { return bar() }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(
    buildImportGraph(root).usedAtoms("packages/capabilities/cloud/src/domains/cloud/putObject/main.ts"),
    ["packages/core/extensions/src/domains/ext/pair/main.ts"],
  )
})

test("a package without an exports field still resolves src/index.ts", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": JSON.stringify({
      name: "@bloup/core-extensions",
      type: "module",
    }),
    "packages/core/extensions/src/index.ts": "export { live } from \"./domains/ext/live/index.ts\"\n",
    "packages/core/extensions/src/domains/ext/live/index.ts": "export { live } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/live/main.ts": "export function live(): boolean { return true }\n",
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import { live } from \"@bloup/core-extensions\"",
      "export function putObject(): boolean { return live() }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(
    buildImportGraph(root).usedAtoms("packages/capabilities/cloud/src/domains/cloud/putObject/main.ts"),
    ["packages/core/extensions/src/domains/ext/live/main.ts"],
  )
})

test("a require-only export condition still resolves the package entry", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": JSON.stringify({
      name: "@bloup/core-extensions",
      type: "module",
      exports: { ".": { require: "./src/index.ts" } },
    }),
    "packages/core/extensions/src/index.ts": "export { live } from \"./domains/ext/live/index.ts\"\n",
    "packages/core/extensions/src/domains/ext/live/index.ts": "export { live } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/live/main.ts": "export function live(): boolean { return true }\n",
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import { live } from \"@bloup/core-extensions\"",
      "export function putObject(): boolean { return live() }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(
    buildImportGraph(root).usedAtoms("packages/capabilities/cloud/src/domains/cloud/putObject/main.ts"),
    ["packages/core/extensions/src/domains/ext/live/main.ts"],
  )
})

test("a value import of a type-only re-export does not mark the type atom", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": "export type { Token } from \"./domains/ext/token.type.ts\"\n",
    "packages/core/extensions/src/domains/ext/token.type.ts": "export type Token = string\n",
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import { Token } from \"@bloup/core-extensions\"",
      "export function putObject(): string { return \"x\" as Token }",
      "",
    ].join("\n"),
  })
  const graph = buildImportGraph(root)
  assert.deepEqual(
    graph.usedAtoms("packages/capabilities/cloud/src/domains/cloud/putObject/main.ts"),
    [],
  )
})

test("import type is not a value package import", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": "export type { Token } from \"./domains/ext/token.type.ts\"\n",
    "packages/core/extensions/src/domains/ext/token.type.ts": "export type Token = string\n",
    "packages/libs/store/package.json": storePkg,
    "packages/libs/store/src/index.ts": "export type { Row } from \"./domains/store/row.type.ts\"\n",
    "packages/libs/store/src/domains/store/row.type.ts": [
      "import type { Token } from \"@bloup/core-extensions\"",
      "export type Row = { id: Token }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(valuePackageImports(root), [])
})

test("import type of a value export is not a runtime edge", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": "export { live } from \"./domains/ext/live/index.ts\"\n",
    "packages/core/extensions/src/domains/ext/live/index.ts": "export { live } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/live/main.ts": "export function live(): boolean { return true }\n",
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import type { live } from \"@bloup/core-extensions\"",
      "export function putObject(): boolean { return false }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(
    buildImportGraph(root).usedAtoms("packages/capabilities/cloud/src/domains/cloud/putObject/main.ts"),
    [],
  )
})
