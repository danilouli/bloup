import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { reachableChangesFor, reachableGateEnabled, reachableProblems } from "./main.ts"

function write(root: string, relative: string, text: string): void {
  const absolute = path.join(root, relative)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, text)
}

function repo(t: import("node:test").TestContext, files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-reachable-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  write(root, "package.json", JSON.stringify({
    workspaces: [
      "packages/core/extensions",
      "packages/capabilities/*",
      "packages/drivers/*",
      "packages/connectors/*",
      "packages/guards/*",
    ],
  }))
  for (const [relative, text] of Object.entries(files)) write(root, relative, text)
  return root
}

const extensionsPkg = JSON.stringify({ name: "@bloup/core-extensions", type: "module", exports: { ".": "./src/index.ts" } })
const cloudPkg = JSON.stringify({ name: "@bloup/cloud", type: "module", exports: { ".": "./src/index.ts" } })
const driverPkg = JSON.stringify({ name: "@bloup/driver-http", type: "module", exports: { ".": "./src/index.ts" } })
const connectorPkg = JSON.stringify({ name: "@bloup/connector-db", type: "module", exports: { ".": "./src/index.ts" } })
const guardPkg = JSON.stringify({ name: "@bloup/architecture-sdlc", type: "module", exports: { ".": "./src/index.ts" } })

const trimAtom = "packages/core/extensions/src/domains/ext/trim/main.ts"
const idleAtom = "packages/core/extensions/src/domains/ext/idle/main.ts"

function baseFiles(cloudImport: string): Record<string, string> {
  return {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": [
      "export { trim } from \"./domains/ext/trim/index.ts\"",
      "export { idle } from \"./domains/ext/idle/index.ts\"",
      "",
    ].join("\n"),
    "packages/core/extensions/src/domains/ext/trim/index.ts": "export { trim } from \"./main.ts\"\n",
    [trimAtom]: "export function trim(value: string): string { return value.trim() }\n",
    "packages/core/extensions/src/domains/ext/idle/index.ts": "export { idle } from \"./main.ts\"\n",
    [idleAtom]: "export function idle(): boolean { return true }\n",
    "packages/capabilities/cloud/package.json": cloudPkg,
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": cloudImport,
  }
}

test("a value change to a reached core/extensions atom is reported as needing accept", (t) => {
  const root = repo(t, baseFiles([
    "import { trim } from \"@bloup/core-extensions\"",
    "export function putObject(key: string): string { return trim(key) }",
    "",
  ].join("\n")))
  const before = "export function trim(value: string): string { return value.trim() }\n"
  const after = "export function trim(value: string): string { return value.trim().toLowerCase() }\n"
  assert.deepEqual(
    reachableProblems(root, [{ path: trimAtom, before, after }]),
    [`${trimAtom}: reachable extension change needs accept`],
  )
})

test("a type-only change to a reached extension is not reported", (t) => {
  const root = repo(t, baseFiles([
    "import { trim } from \"@bloup/core-extensions\"",
    "export function putObject(key: string): string { return trim(key) }",
    "",
  ].join("\n")))
  const before = [
    "export type Mode = \"strict\"",
    "export function trim(value: string): string { return value.trim() }",
    "",
  ].join("\n")
  const after = [
    "export type Mode = \"strict\" | \"loose\"",
    "export function trim(value: string): string { return value.trim() }",
    "",
  ].join("\n")
  assert.deepEqual(reachableProblems(root, [{ path: trimAtom, before, after }]), [])
})

test("a value change to an unreached extension atom is not reported", (t) => {
  const root = repo(t, baseFiles([
    "import { trim } from \"@bloup/core-extensions\"",
    "export function putObject(key: string): string { return trim(key) }",
    "",
  ].join("\n")))
  const before = "export function idle(): boolean { return true }\n"
  const after = "export function idle(): boolean { return false }\n"
  assert.deepEqual(reachableProblems(root, [{ path: idleAtom, before, after }]), [])
})

test("a value change outside core/extensions is not reported even when reached", (t) => {
  const lockedMain = "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts"
  const root = repo(t, baseFiles([
    "import { trim } from \"@bloup/core-extensions\"",
    "export function putObject(key: string): string { return trim(key) }",
    "",
  ].join("\n")))
  const before = "import { trim } from \"@bloup/core-extensions\"\nexport function putObject(key: string): string { return trim(key) }\n"
  const after = "import { trim } from \"@bloup/core-extensions\"\nexport function putObject(key: string): string { return trim(key).toUpperCase() }\n"
  assert.deepEqual(reachableProblems(root, [{ path: lockedMain, before, after }]), [])
})

function trimChange() {
  return {
    path: trimAtom,
    before: "export function trim(value: string): string { return value.trim() }\n",
    after: "export function trim(value: string): string { return value.trim().toUpperCase() }\n",
  }
}

test("a driver alone puts a reached extension under the gate", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": "export { trim } from \"./domains/ext/trim/index.ts\"\n",
    "packages/core/extensions/src/domains/ext/trim/index.ts": "export { trim } from \"./main.ts\"\n",
    [trimAtom]: "export function trim(value: string): string { return value.trim() }\n",
    "packages/drivers/http/package.json": driverPkg,
    "packages/drivers/http/src/index.ts": "export { request } from \"./domains/http/request/index.ts\"\n",
    "packages/drivers/http/src/domains/http/request/index.ts": "export { request } from \"./main.ts\"\n",
    "packages/drivers/http/src/domains/http/request/main.ts": [
      "import { trim } from \"@bloup/core-extensions\"",
      "export function request(path: string): string { return trim(path) }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(reachableProblems(root, [trimChange()]), [
    `${trimAtom}: reachable extension change needs accept`,
  ])
})

test("a connector alone puts a reached extension under the gate", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": "export { trim } from \"./domains/ext/trim/index.ts\"\n",
    "packages/core/extensions/src/domains/ext/trim/index.ts": "export { trim } from \"./main.ts\"\n",
    [trimAtom]: "export function trim(value: string): string { return value.trim() }\n",
    "packages/connectors/db/package.json": connectorPkg,
    "packages/connectors/db/src/index.ts": "export { client } from \"./domains/db/client/index.ts\"\n",
    "packages/connectors/db/src/domains/db/client/index.ts": "export { client } from \"./main.ts\"\n",
    "packages/connectors/db/src/domains/db/client/main.ts": [
      "import { trim } from \"@bloup/core-extensions\"",
      "export function client(): string { return trim(\"db\") }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(reachableProblems(root, [trimChange()]), [
    `${trimAtom}: reachable extension change needs accept`,
  ])
})

test("a guard alone puts a reached extension under the gate", (t) => {
  const root = repo(t, {
    "packages/core/extensions/package.json": extensionsPkg,
    "packages/core/extensions/src/index.ts": "export { trim } from \"./domains/ext/trim/index.ts\"\n",
    "packages/core/extensions/src/domains/ext/trim/index.ts": "export { trim } from \"./main.ts\"\n",
    [trimAtom]: "export function trim(value: string): string { return value.trim() }\n",
    "packages/guards/architecture-sdlc/package.json": guardPkg,
    "packages/guards/architecture-sdlc/src/index.ts": "export { check } from \"./domains/check/run/index.ts\"\n",
    "packages/guards/architecture-sdlc/src/domains/check/run/index.ts": "export { check } from \"./main.ts\"\n",
    "packages/guards/architecture-sdlc/src/domains/check/run/main.ts": [
      "import { trim } from \"@bloup/core-extensions\"",
      "export function check(): string { return trim(\"ok\") }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(reachableProblems(root, [trimChange()]), [
    `${trimAtom}: reachable extension change needs accept`,
  ])
})

test("reachableChangesFor keeps modified extensions and drops deletes and non-extensions", () => {
  const contents = {
    before: (file: string) => `before:${file}`,
    after: (file: string) => `after:${file}`,
  }
  assert.deepEqual(
    reachableChangesFor(
      [
        { path: trimAtom, status: "M" },
        { path: trimAtom, status: "D" },
        { path: "packages/capabilities/cloud/src/main.ts", status: "M" },
        { path: idleAtom, status: "A" },
      ],
      contents,
    ),
    [
      { path: trimAtom, before: `before:${trimAtom}`, after: `after:${trimAtom}` },
      { path: idleAtom, before: `before:${idleAtom}`, after: `after:${idleAtom}` },
    ],
  )
})

test("the reachable gate flag is on so the protected-path gate labels reachable changes", () => {
  assert.equal(reachableGateEnabled, true)
})
