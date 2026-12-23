import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import ts from "typescript"
import {
  hasExportModifier,
  listChildDirs,
  listTsFiles,
  sourceOf,
  toPosixRelative,
  workspaceTypeProgram,
} from "./main.ts"

function write(root: string, relative: string, text: string): void {
  const absolute = path.join(root, relative)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, text)
}

test("a missing tsconfig yields null", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-wtp-missing-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  assert.equal(workspaceTypeProgram(root), null)
})

test("a workspace tsconfig yields a program and checker that loads .ts sources", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-wtp-ok-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  write(root, "tsconfig.json", JSON.stringify({
    compilerOptions: { strict: true, module: "ESNext", moduleResolution: "bundler", target: "ES2022", noEmit: true },
    include: ["packages/**/*.ts"],
  }))
  write(root, "packages/a.ts", "export type A = number\n")
  const loaded = workspaceTypeProgram(root)
  assert.ok(loaded !== null)
  assert.ok(loaded.program.getSourceFiles().some((file) => file.fileName.endsWith(`${path.sep}a.ts`) || file.fileName.endsWith("/a.ts")))
  assert.equal(typeof loaded.checker.getFullyQualifiedName, "function")
  const located = sourceOf(loaded, root, path.join(root, "packages/a.ts"))
  assert.ok(located !== null)
  assert.equal(located.file, "packages/a.ts")
  assert.equal(sourceOf(loaded, root, path.join(root, "packages/missing.ts")), null)
})

test("toPosixRelative normalizes separators", () => {
  const root = path.join("/tmp", "root")
  assert.equal(toPosixRelative(root, path.join(root, "packages", "core", "a.ts")), "packages/core/a.ts")
})

test("listTsFiles walks sources and skips tests, declarations, and node_modules", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-wtp-list-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  write(root, "src/main.ts", "export const n = 1\n")
  write(root, "src/main.test.ts", "export const t = 1\n")
  write(root, "src/main.d.ts", "export type T = number\n")
  write(root, "src/nested/util.ts", "export const u = 1\n")
  write(root, "src/node_modules/pkg/index.ts", "export const bad = 1\n")
  write(root, "src/.hidden/secret.ts", "export const s = 1\n")
  write(root, "src/readme.md", "# no\n")
  const files = listTsFiles(path.join(root, "src")).map((file) => toPosixRelative(root, file)).sort()
  assert.deepEqual(files, ["src/main.ts", "src/nested/util.ts"])
  assert.deepEqual(listTsFiles(path.join(root, "missing")), [])
})

test("listChildDirs lists non-hidden directories only", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-wtp-dirs-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(path.join(root, "keep"), { recursive: true })
  mkdirSync(path.join(root, ".skip"), { recursive: true })
  write(root, "file.ts", "export {}\n")
  const dirs = listChildDirs(root).map((dir) => path.basename(dir)).sort()
  assert.deepEqual(dirs, ["keep"])
  assert.deepEqual(listChildDirs(path.join(root, "missing")), [])
})

test("hasExportModifier detects export on declarations", () => {
  const source = ts.createSourceFile("x.ts", "export function a() {}\nfunction b() {}\n", ts.ScriptTarget.Latest, true)
  const exported = source.statements[0]
  const local = source.statements[1]
  assert.ok(ts.isFunctionDeclaration(exported) && ts.isFunctionDeclaration(local))
  assert.equal(hasExportModifier(exported.modifiers), true)
  assert.equal(hasExportModifier(local.modifiers), false)
  assert.equal(hasExportModifier(undefined), false)
})
