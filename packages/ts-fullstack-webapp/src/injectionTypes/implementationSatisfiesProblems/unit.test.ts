import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { implementationSatisfiesProblems } from "./main.ts"

function write(root: string, relative: string, text: string): void {
  const absolute = path.join(root, relative)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, text)
}

function repo(t: import("node:test").TestContext, files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-implementation-satisfies-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  write(root, "package.json", JSON.stringify({
    workspaces: [
      "packages/core/domain",
      "packages/drivers/*",
      "packages/injectables/*",
    ],
  }))
  write(root, "tsconfig.json", JSON.stringify({
    compilerOptions: {
      strict: true,
      module: "ESNext",
      moduleResolution: "bundler",
      target: "ES2022",
      noEmit: true,
      paths: {
        "@bloup/core-domain": ["./packages/core/domain/src/index.ts"],
        "@bloup/driver-libsql": ["./packages/drivers/libsql/src/index.ts"],
      },
    },
    include: ["packages/**/*.ts"],
  }))
  for (const [relative, text] of Object.entries(files)) write(root, relative, text)
  return root
}

const pkg = (name: string) => JSON.stringify({ name, type: "module", exports: { ".": "./src/index.ts" } })

const domainPort = {
  "packages/core/domain/package.json": pkg("@bloup/core-domain"),
  "packages/core/domain/src/index.ts": "export type { Payment } from \"./domains/payment/payment.type.ts\"\n",
  "packages/core/domain/src/domains/payment/payment.type.ts": [
    "export type Payment = { charge: (amount: number) => Promise<void> }",
    "",
  ].join("\n"),
}

const driverBatch = {
  "packages/drivers/libsql/package.json": pkg("@bloup/driver-libsql"),
  "packages/drivers/libsql/src/index.ts": "export type { Batch } from \"./domains/sql/batch.type.ts\"\n",
  "packages/drivers/libsql/src/domains/sql/batch.type.ts": [
    "export type Batch = (statements: readonly string[]) => Promise<readonly string[]>",
    "",
  ].join("\n"),
}

const factoryFile = "packages/injectables/memory-store/src/domains/store/createMemoryPayment/main.ts"

test("an injectable factory that satisfies a core/domain port is not reported", (t) => {
  const root = repo(t, {
    ...domainPort,
    ...driverBatch,
    "packages/injectables/memory-store/package.json": pkg("@bloup/memory-store"),
    "packages/injectables/memory-store/src/index.ts": "export { createMemoryPayment } from \"./domains/store/createMemoryPayment/index.ts\"\n",
    "packages/injectables/memory-store/src/domains/store/createMemoryPayment/index.ts": "export { createMemoryPayment } from \"./main.ts\"\n",
    [factoryFile]: [
      "import type { Payment } from \"@bloup/core-domain\"",
      "export function createMemoryPayment() {",
      "  return {",
      "    charge: async (_amount: number) => undefined,",
      "  } satisfies Payment",
      "}",
      "",
    ].join("\n"),
  })
  assert.deepEqual(implementationSatisfiesProblems(root), [])
})

test("an injectable factory that satisfies a driver contract is not reported", (t) => {
  const root = repo(t, {
    ...domainPort,
    ...driverBatch,
    "packages/injectables/memory-store/package.json": pkg("@bloup/memory-store"),
    "packages/injectables/memory-store/src/index.ts": "export { createMemoryBatch } from \"./domains/store/createMemoryBatch/index.ts\"\n",
    "packages/injectables/memory-store/src/domains/store/createMemoryBatch/index.ts": "export { createMemoryBatch } from \"./main.ts\"\n",
    "packages/injectables/memory-store/src/domains/store/createMemoryBatch/main.ts": [
      "import type { Batch } from \"@bloup/driver-libsql\"",
      "export function createMemoryBatch() {",
      "  return (async (statements: readonly string[]) => [...statements]) satisfies Batch",
      "}",
      "",
    ].join("\n"),
  })
  assert.deepEqual(implementationSatisfiesProblems(root), [])
})

test("an injectable factory without satisfies is reported", (t) => {
  const root = repo(t, {
    ...domainPort,
    ...driverBatch,
    "packages/injectables/memory-store/package.json": pkg("@bloup/memory-store"),
    "packages/injectables/memory-store/src/index.ts": "export { createMemoryPayment } from \"./domains/store/createMemoryPayment/index.ts\"\n",
    "packages/injectables/memory-store/src/domains/store/createMemoryPayment/index.ts": "export { createMemoryPayment } from \"./main.ts\"\n",
    [factoryFile]: [
      "export function createMemoryPayment() {",
      "  return {",
      "    charge: async (_amount: number) => undefined,",
      "  }",
      "}",
      "",
    ].join("\n"),
  })
  assert.deepEqual(implementationSatisfiesProblems(root), [
    `${factoryFile}: createMemoryPayment satisfies no core/domain port or driver contract`,
  ])
})

test("a satisfies of a type not imported from core-domain or a driver is reported", (t) => {
  const root = repo(t, {
    ...domainPort,
    ...driverBatch,
    "packages/injectables/memory-store/package.json": pkg("@bloup/memory-store"),
    "packages/injectables/memory-store/src/index.ts": "export { createMemoryPayment } from \"./domains/store/createMemoryPayment/index.ts\"\n",
    "packages/injectables/memory-store/src/domains/store/createMemoryPayment/index.ts": "export { createMemoryPayment } from \"./main.ts\"\n",
    [factoryFile]: [
      "type LocalPayment = { charge: (amount: number) => Promise<void> }",
      "export function createMemoryPayment() {",
      "  return {",
      "    charge: async (_amount: number) => undefined,",
      "  } satisfies LocalPayment",
      "}",
      "",
    ].join("\n"),
  })
  assert.deepEqual(implementationSatisfiesProblems(root), [
    `${factoryFile}: createMemoryPayment satisfies no core/domain port or driver contract`,
  ])
})

test("a satisfies via value import or non-driver module is reported", (t) => {
  const valueImportFile = "packages/injectables/memory-store/src/domains/store/createValuePayment/main.ts"
  const otherModuleFile = "packages/injectables/memory-store/src/domains/store/createOtherPayment/main.ts"
  const root = repo(t, {
    ...domainPort,
    ...driverBatch,
    "packages/injectables/memory-store/package.json": pkg("@bloup/memory-store"),
    "packages/injectables/memory-store/src/index.ts": [
      "export { createValuePayment } from \"./domains/store/createValuePayment/index.ts\"",
      "export { createOtherPayment } from \"./domains/store/createOtherPayment/index.ts\"",
      "",
    ].join("\n"),
    "packages/injectables/memory-store/src/domains/store/createValuePayment/index.ts": "export { createValuePayment } from \"./main.ts\"\n",
    [valueImportFile]: [
      "import { Payment } from \"@bloup/core-domain\"",
      "export function createValuePayment() {",
      "  return {",
      "    charge: async (_amount: number) => undefined,",
      "  } satisfies Payment",
      "}",
      "",
    ].join("\n"),
    "packages/injectables/memory-store/src/domains/store/createOtherPayment/index.ts": "export { createOtherPayment } from \"./main.ts\"\n",
    [otherModuleFile]: [
      "import type { Payment } from \"@bloup/core-usages\"",
      "export function createOtherPayment() {",
      "  return {",
      "    charge: async (_amount: number) => undefined,",
      "  } satisfies Payment",
      "}",
      "",
    ].join("\n"),
  })
  assert.deepEqual(implementationSatisfiesProblems(root).sort(), [
    `${otherModuleFile}: createOtherPayment satisfies no core/domain port or driver contract`,
    `${valueImportFile}: createValuePayment satisfies no core/domain port or driver contract`,
  ].sort())
})

test("a factory outside packages/injectables is not scanned", (t) => {
  const root = repo(t, {
    ...domainPort,
    ...driverBatch,
    "packages/libs/other/package.json": pkg("@bloup/other"),
    "packages/libs/other/src/index.ts": "export { createBare } from \"./createBare.ts\"\n",
    "packages/libs/other/src/createBare.ts": [
      "export function createBare() {",
      "  return { charge: async (_amount: number) => undefined }",
      "}",
      "",
    ].join("\n"),
    "packages/injectables/memory-store/package.json": pkg("@bloup/memory-store"),
    "packages/injectables/memory-store/src/index.ts": "export { createMemoryPayment } from \"./domains/store/createMemoryPayment/index.ts\"\n",
    "packages/injectables/memory-store/src/domains/store/createMemoryPayment/index.ts": "export { createMemoryPayment } from \"./main.ts\"\n",
    [factoryFile]: [
      "import type { Payment } from \"@bloup/core-domain\"",
      "export function createMemoryPayment() {",
      "  return {",
      "    charge: async (_amount: number) => undefined,",
      "  } satisfies Payment",
      "}",
      "",
    ].join("\n"),
  })
  assert.deepEqual(implementationSatisfiesProblems(root), [])
})
