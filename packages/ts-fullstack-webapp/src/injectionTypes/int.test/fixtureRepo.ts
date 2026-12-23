import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

export const domainBatchFile = "packages/core/domain/src/domains/sql/batch.type.ts"
export const usageTypingFile = "packages/core/usages/src/domains/checkout/typing.ts"
export const goodMakeFile = "packages/core/usages/src/domains/checkout/makeCheckout/main.ts"
export const badMakeFile = "packages/core/usages/src/domains/checkout/makeLocal/main.ts"
export const goodFactoryFile = "packages/injectables/memory-store/src/domains/store/createMemoryPayment/main.ts"
export const badFactoryFile = "packages/injectables/memory-store/src/domains/store/createBarePayment/main.ts"

function write(root: string, relative: string, text: string): void {
  const absolute = path.join(root, relative)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, text)
}

const pkg = (name: string) => JSON.stringify({ name, type: "module", exports: { ".": "./src/index.ts" } })

/** Fixture workspace: core domain/extensions/usages, a driver, and injectables with mixed good and bad cases. */
export function fixtureRepo(t: import("node:test").TestContext): string {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-injection-types-int-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  write(root, "package.json", JSON.stringify({
    workspaces: [
      "packages/core/domain",
      "packages/core/extensions",
      "packages/core/usages",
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
        "@bloup/core-extensions": ["./packages/core/extensions/src/index.ts"],
        "@bloup/core-usages": ["./packages/core/usages/src/index.ts"],
        "@bloup/driver-libsql": ["./packages/drivers/libsql/src/index.ts"],
      },
    },
    include: ["packages/**/*.ts"],
  }))
  const files: Record<string, string> = {
    "packages/core/domain/package.json": pkg("@bloup/core-domain"),
    "packages/core/domain/src/index.ts": [
      "export type { Payment } from \"./domains/payment/payment.type.ts\"",
      "export type { Id } from \"./domains/ids/id.type.ts\"",
      "export type { Batch } from \"./domains/sql/batch.type.ts\"",
      "",
    ].join("\n"),
    "packages/core/domain/src/domains/payment/payment.type.ts": [
      "export type Payment = { charge: (amount: number) => Promise<void> }",
      "",
    ].join("\n"),
    "packages/core/domain/src/domains/ids/id.type.ts": "export type Id = string\n",
    [domainBatchFile]: [
      "export type Batch = (statements: readonly string[]) => Promise<readonly string[]>",
      "",
    ].join("\n"),
    "packages/core/extensions/package.json": pkg("@bloup/core-extensions"),
    "packages/core/extensions/src/index.ts": "export type { Maybe } from \"./domains/maybe/maybe.type.ts\"\n",
    "packages/core/extensions/src/domains/maybe/maybe.type.ts": "export type Maybe<T> = T | null\n",
    "packages/drivers/libsql/package.json": pkg("@bloup/driver-libsql"),
    "packages/drivers/libsql/src/index.ts": "export type { Batch } from \"./domains/sql/batch.type.ts\"\n",
    "packages/drivers/libsql/src/domains/sql/batch.type.ts": [
      "export type Batch = (statements: readonly string[]) => Promise<readonly string[]>",
      "",
    ].join("\n"),
    "packages/core/usages/package.json": pkg("@bloup/core-usages"),
    "packages/core/usages/src/index.ts": [
      "export { makeCheckout } from \"./domains/checkout/makeCheckout/index.ts\"",
      "export { makeLocal } from \"./domains/checkout/makeLocal/index.ts\"",
      "",
    ].join("\n"),
    "packages/core/usages/src/domains/checkout/makeCheckout/index.ts": "export { makeCheckout } from \"./main.ts\"\n",
    [goodMakeFile]: [
      "import type { Payment } from \"@bloup/core-domain\"",
      "import type { Maybe } from \"@bloup/core-extensions\"",
      "export function makeCheckout(deps: { payment: Payment; label: Maybe<string>; amount: number }) {",
      "  return () => deps.payment.charge(deps.amount)",
      "}",
      "",
    ].join("\n"),
    [usageTypingFile]: "export type LocalPayment = { charge: (amount: number) => Promise<void> }\n",
    "packages/core/usages/src/domains/checkout/makeLocal/index.ts": "export { makeLocal } from \"./main.ts\"\n",
    [badMakeFile]: [
      "import type { LocalPayment } from \"../typing.ts\"",
      "export function makeLocal(deps: { payment: LocalPayment }) {",
      "  return () => deps.payment.charge(1)",
      "}",
      "",
    ].join("\n"),
    "packages/injectables/memory-store/package.json": pkg("@bloup/memory-store"),
    "packages/injectables/memory-store/src/index.ts": [
      "export { createMemoryPayment } from \"./domains/store/createMemoryPayment/index.ts\"",
      "export { createBarePayment } from \"./domains/store/createBarePayment/index.ts\"",
      "",
    ].join("\n"),
    "packages/injectables/memory-store/src/domains/store/createMemoryPayment/index.ts": "export { createMemoryPayment } from \"./main.ts\"\n",
    [goodFactoryFile]: [
      "import type { Payment } from \"@bloup/core-domain\"",
      "export function createMemoryPayment() {",
      "  return {",
      "    charge: async (_amount: number) => undefined,",
      "  } satisfies Payment",
      "}",
      "",
    ].join("\n"),
    "packages/injectables/memory-store/src/domains/store/createBarePayment/index.ts": "export { createBarePayment } from \"./main.ts\"\n",
    [badFactoryFile]: [
      "export function createBarePayment() {",
      "  return {",
      "    charge: async (_amount: number) => undefined,",
      "  }",
      "}",
      "",
    ].join("\n"),
  }
  for (const [relative, text] of Object.entries(files)) write(root, relative, text)
  return root
}
