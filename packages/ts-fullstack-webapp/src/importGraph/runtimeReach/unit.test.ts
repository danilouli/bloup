import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { buildImportGraph } from "../buildImportGraph/main.ts"
import { runtimeReach } from "./main.ts"

function write(root: string, relative: string, text: string): void {
  const absolute = path.join(root, relative)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, text)
}

function repo(t: import("node:test").TestContext, files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-runtime-reach-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  write(root, "package.json", JSON.stringify({
    workspaces: ["packages/core/extensions", "packages/capabilities/*", "packages/drivers/*"],
  }))
  for (const [relative, text] of Object.entries(files)) write(root, relative, text)
  return root
}

const extensionsPkg = JSON.stringify({ name: "@bloup/core-extensions", type: "module", exports: { ".": "./src/index.ts" } })
const cloudPkg = JSON.stringify({ name: "@bloup/cloud", type: "module", exports: { ".": "./src/index.ts" } })
const driverPkg = JSON.stringify({ name: "@bloup/driver-http", type: "module", exports: { ".": "./src/index.ts" } })

test("reach from locked code includes a directly imported extension atom", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": "export { trim } from \"./domains/ext/trim/index.ts\"\n",
    "packages/core/extensions/src/domains/ext/trim/index.ts": "export { trim } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/trim/main.ts": "export function trim(value: string): string { return value.trim() }\n",
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import { trim } from \"@bloup/core-extensions\"",
      "export function putObject(key: string): string { return trim(key) }",
      "",
    ].join("\n"),
  })
  const reached = runtimeReach(buildImportGraph(root), ["packages/capabilities/cloud"])
  assert.ok(reached.has("packages/capabilities/cloud/src/domains/cloud/putObject/main.ts"))
  assert.ok(reached.has("packages/core/extensions/src/domains/ext/trim/main.ts"))
})

test("reach is transitive through an extension used by an extension used by locked code", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": [
      "export { outer } from \"./domains/ext/outer/index.ts\"",
      "export { inner } from \"./domains/ext/inner/index.ts\"",
      "",
    ].join("\n"),
    "packages/core/extensions/src/domains/ext/inner/index.ts": "export { inner } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/inner/main.ts": "export function inner(): number { return 1 }\n",
    "packages/core/extensions/src/domains/ext/outer/index.ts": "export { outer } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/outer/main.ts": [
      "import { inner } from \"../inner/index.ts\"",
      "export function outer(): number { return inner() }",
      "",
    ].join("\n"),
    "packages/drivers/http/package.json": driverPkg,
    "packages/drivers/http/src/index.ts": "export { request } from \"./domains/http/request/index.ts\"\n",
    "packages/drivers/http/src/domains/http/request/index.ts": "export { request } from \"./main.ts\"\n",
    "packages/drivers/http/src/domains/http/request/main.ts": [
      "import { outer } from \"@bloup/core-extensions\"",
      "export function request(): number { return outer() }",
      "",
    ].join("\n"),
  })
  const reached = runtimeReach(buildImportGraph(root), ["packages/drivers/http"])
  assert.ok(reached.has("packages/core/extensions/src/domains/ext/outer/main.ts"))
  assert.ok(reached.has("packages/core/extensions/src/domains/ext/inner/main.ts"))
})



test("a single locked source file still reaches its imported extension atom", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": "export { trim } from \"./domains/ext/trim/index.ts\"\n",
    "packages/core/extensions/src/domains/ext/trim/index.ts": "export { trim } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/trim/main.ts": "export function trim(value: string): string { return value.trim() }\n",
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/main.ts": [
      "import { trim } from \"@bloup/core-extensions\"",
      "export function putObject(key: string): string { return trim(key) }",
      "",
    ].join("\n"),
  })
  const reached = runtimeReach(buildImportGraph(root), ["packages/capabilities/cloud"])
  assert.ok(reached.has("packages/capabilities/cloud/src/main.ts"))
  assert.ok(reached.has("packages/core/extensions/src/domains/ext/trim/main.ts"))
})

test("reach terminates when extension atoms import each other in a cycle", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": [
      "export { left } from \"./domains/ext/left/index.ts\"",
      "export { right } from \"./domains/ext/right/index.ts\"",
      "",
    ].join("\n"),
    "packages/core/extensions/src/domains/ext/left/index.ts": "export { left } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/left/main.ts": [
      "import { right } from \"../right/index.ts\"",
      "export function left(): number { return right() }",
      "",
    ].join("\n"),
    "packages/core/extensions/src/domains/ext/right/index.ts": "export { right } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/right/main.ts": [
      "import { left } from \"../left/index.ts\"",
      "export function right(): number { return 1 }",
      "",
    ].join("\n"),
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import { left } from \"@bloup/core-extensions\"",
      "export function putObject(): number { return left() }",
      "",
    ].join("\n"),
  })
  const reached = runtimeReach(buildImportGraph(root), ["packages/capabilities/cloud"])
  assert.ok(reached.has("packages/core/extensions/src/domains/ext/left/main.ts"))
  assert.ok(reached.has("packages/core/extensions/src/domains/ext/right/main.ts"))
})

test("a type-only import does not put an extension atom in runtime reach", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": "export type { Id } from \"./domains/ext/id.type.ts\"\nexport { live } from \"./domains/ext/live/index.ts\"\n",
    "packages/core/extensions/src/domains/ext/id.type.ts": "export type Id = string\n",
    "packages/core/extensions/src/domains/ext/live/index.ts": "export { live } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/live/main.ts": "export function live(): boolean { return true }\n",
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import type { Id } from \"@bloup/core-extensions\"",
      "export function putObject(id: Id): Id { return id }",
      "",
    ].join("\n"),
  })
  const reached = runtimeReach(buildImportGraph(root), ["packages/capabilities/cloud"])
  assert.ok(!reached.has("packages/core/extensions/src/domains/ext/id.type.ts"))
  assert.ok(!reached.has("packages/core/extensions/src/domains/ext/live/main.ts"))
})
