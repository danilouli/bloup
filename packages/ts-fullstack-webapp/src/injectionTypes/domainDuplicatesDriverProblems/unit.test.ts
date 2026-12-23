import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { domainDuplicatesDriverProblems } from "./main.ts"

function write(root: string, relative: string, text: string): void {
  const absolute = path.join(root, relative)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, text)
}

function repo(t: import("node:test").TestContext, files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-domain-duplicates-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  write(root, "package.json", JSON.stringify({
    workspaces: [
      "packages/core/domain",
      "packages/drivers/*",
      "packages/connectors/*",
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
        "@bloup/connector-db": ["./packages/connectors/db/src/index.ts"],
      },
    },
    include: ["packages/**/*.ts"],
  }))
  for (const [relative, text] of Object.entries(files)) write(root, relative, text)
  return root
}

const pkg = (name: string) => JSON.stringify({ name, type: "module", exports: { ".": "./src/index.ts" } })

const driverBatch = {
  "packages/drivers/libsql/package.json": pkg("@bloup/driver-libsql"),
  "packages/drivers/libsql/src/index.ts": "export type { Batch } from \"./domains/sql/batch.type.ts\"\n",
  "packages/drivers/libsql/src/domains/sql/batch.type.ts": [
    "export type Batch = (statements: readonly string[]) => Promise<readonly string[]>",
    "",
  ].join("\n"),
}

test("a domain type that copies a driver Batch contract is reported", (t) => {
  const domainBatch = "packages/core/domain/src/domains/sql/batch.type.ts"
  const root = repo(t, {
    ...driverBatch,
    "packages/core/domain/package.json": pkg("@bloup/core-domain"),
    "packages/core/domain/src/index.ts": "export type { Batch } from \"./domains/sql/batch.type.ts\"\n",
    [domainBatch]: [
      "export type Batch = (statements: readonly string[]) => Promise<readonly string[]>",
      "",
    ].join("\n"),
  })
  assert.deepEqual(domainDuplicatesDriverProblems(root), [
    `${domainBatch}: Batch has the shape of @bloup/driver-libsql:Batch; a technical contract lives in its driver`,
  ])
})

test("a domain type unlike any driver or connector type is not reported", (t) => {
  const root = repo(t, {
    ...driverBatch,
    "packages/core/domain/package.json": pkg("@bloup/core-domain"),
    "packages/core/domain/src/index.ts": "export type { Payment } from \"./domains/payment/payment.type.ts\"\n",
    "packages/core/domain/src/domains/payment/payment.type.ts": [
      "export type Payment = { charge: (amount: number) => Promise<void> }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(domainDuplicatesDriverProblems(root), [])
})

test("a primitive alias in core/domain is not reported", (t) => {
  const root = repo(t, {
    ...driverBatch,
    "packages/core/domain/package.json": pkg("@bloup/core-domain"),
    "packages/core/domain/src/index.ts": "export type { Id, Kind } from \"./domains/ids/id.type.ts\"\n",
    "packages/core/domain/src/domains/ids/id.type.ts": [
      "export type Id = string",
      "export type Kind = \"open\" | \"closed\"",
      "",
    ].join("\n"),
  })
  assert.deepEqual(domainDuplicatesDriverProblems(root), [])
})

test("a domain type that copies a connector contract is reported", (t) => {
  const domainClient = "packages/core/domain/src/domains/db/client.type.ts"
  const root = repo(t, {
    ...driverBatch,
    "packages/connectors/db/package.json": pkg("@bloup/connector-db"),
    "packages/connectors/db/src/index.ts": "export type { DbClient } from \"./domains/db/client.type.ts\"\n",
    "packages/connectors/db/src/domains/db/client.type.ts": [
      "export type DbClient = { execute: (sql: string) => Promise<number> }",
      "",
    ].join("\n"),
    "packages/core/domain/package.json": pkg("@bloup/core-domain"),
    "packages/core/domain/src/index.ts": "export type { DbClient } from \"./domains/db/client.type.ts\"\n",
    [domainClient]: [
      "export type DbClient = { execute: (sql: string) => Promise<number> }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(domainDuplicatesDriverProblems(root), [
    `${domainClient}: DbClient has the shape of @bloup/connector-db:DbClient; a technical contract lives in its driver`,
  ])
})

test("a workspace without packages/core/domain reports nothing", (t) => {
  const root = repo(t, {
    ...driverBatch,
  })
  assert.deepEqual(domainDuplicatesDriverProblems(root), [])
})

test("a driver package without package.json uses the folder name in the report", (t) => {
  const domainBatch = "packages/core/domain/src/domains/sql/batch.type.ts"
  const root = repo(t, {
    "packages/drivers/libsql/src/index.ts": "export type { Batch } from \"./domains/sql/batch.type.ts\"\n",
    "packages/drivers/libsql/src/domains/sql/batch.type.ts": [
      "export type Batch = (statements: readonly string[]) => Promise<readonly string[]>",
      "",
    ].join("\n"),
    "packages/core/domain/package.json": pkg("@bloup/core-domain"),
    "packages/core/domain/src/index.ts": "export type { Batch } from \"./domains/sql/batch.type.ts\"\n",
    [domainBatch]: [
      "export type Batch = (statements: readonly string[]) => Promise<readonly string[]>",
      "",
    ].join("\n"),
  })
  assert.deepEqual(domainDuplicatesDriverProblems(root), [
    `${domainBatch}: Batch has the shape of libsql:Batch; a technical contract lives in its driver`,
  ])
})
