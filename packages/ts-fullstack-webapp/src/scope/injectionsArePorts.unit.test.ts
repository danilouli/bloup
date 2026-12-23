import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import { injectionsArePorts } from "../index.ts"

const tsconfig = JSON.stringify({
  compilerOptions: {
    strict: true,
    module: "ESNext",
    moduleResolution: "bundler",
    target: "ES2022",
    noEmit: true,
  },
  include: ["packages/**/*.ts"],
})

const usage = "packages/core/usages/src/checkout/makeCheckout.ts"
const payment = "packages/core/domain/src/payment.ts"
const maybe = "packages/core/extensions/src/maybe.ts"
const outside = "not in core/domain or core/extensions"

function project(t: TestContext, files: Record<string, string>): string {
  return writeProject(t, { "tsconfig.json": tsconfig, ...files })
}

function run(root: string, options?: { usageFolders?: readonly string[]; allowedFolders?: readonly string[] }) {
  return injectionsArePorts(options)({ root, scopePath: "", paths: [], getTraits: () => new Map() })
}

function ports(): Record<string, string> {
  return {
    [payment]: "export type Payment = { charge: (amount: number) => Promise<void> }\n",
    [maybe]: "export type Maybe<T> = T | null\n",
  }
}

function injects(file: string, name: string, prop: string, type: string, declared: string): string {
  return `${file}: ${name} injects ${prop}: ${type} declared in ${declared}, ${outside}`
}

test("a make function that injects domain and extensions ports passes", (t) => {
  const root = project(t, {
    ...ports(),
    "packages/core/domain/src/makeLeak.ts": "export function makeLeak() { return 1 }\n",
    [usage]: [
      "import type { Payment } from \"../../../domain/src/payment.ts\"",
      "import type { Maybe } from \"../../../extensions/src/maybe.ts\"",
      "export function makeCheckout(deps: { payment: Payment; label: Maybe<string> }) {",
      "  return deps.label ?? deps.payment.charge(1)",
      "}",
      "",
    ].join("\n"),
  })
  assert.deepEqual(run(root), [true])
})

test("primitives, function types, and lib types are not injection problems", (t) => {
  const root = project(t, {
    [usage]: [
      "export function makeCheckout(deps: { amount: number; now: () => number; at: Date }) {",
      "  return deps.amount + deps.now() + deps.at.getTime()",
      "}",
      "",
    ].join("\n"),
  })
  assert.deepEqual(run(root), [true])
})

test("a driver or injectable type fails with its declaration path", (t) => {
  const driver = "packages/drivers/pay/src/driver.ts"
  const injectable = "packages/injectables/pay/src/port.ts"
  const root = project(t, {
    [driver]: "export interface PayDriver { charge(amount: number): Promise<void> }\n",
    [injectable]: "export interface PayPort { charge(amount: number): Promise<void> }\n",
    [usage]: [
      "import type { PayDriver } from \"../../../../drivers/pay/src/driver.ts\"",
      "import type { PayPort } from \"../../../../injectables/pay/src/port.ts\"",
      "export function makePay(deps: { zebra: PayDriver; alpha: PayPort }) {",
      "  return deps.zebra.charge(1)",
      "}",
      "",
    ].join("\n"),
  })
  assert.deepEqual(run(root), [false, [
    injects(usage, "makePay", "alpha", "PayPort", injectable),
    injects(usage, "makePay", "zebra", "PayDriver", driver),
  ]])
  assert.deepEqual(run(root, {
    allowedFolders: ["packages/core/domain", "packages/core/extensions", "packages/drivers", "packages/injectables"],
  }), [true])
})

test("a typed const arrow injecting a driver type fails like a function", (t) => {
  const driver = "packages/drivers/pay/src/driver.ts"
  const root = project(t, {
    [driver]: "export interface PayDriver { charge(amount: number): Promise<void> }\n",
    [usage]: [
      "import type { PayDriver } from \"../../../../drivers/pay/src/driver.ts\"",
      "type MakeCheckout = (deps: { pay: PayDriver }) => Promise<void>",
      "export const makeCheckout: MakeCheckout = async (deps) => { await deps.pay.charge(1) }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(run(root), [false, [injects(usage, "makeCheckout", "pay", "PayDriver", driver)]])
})

test("a typed const arrow injecting only ports passes", (t) => {
  const root = project(t, {
    ...ports(),
    [usage]: [
      "import type { Payment } from \"../../../domain/src/payment.ts\"",
      "type MakeCheckout = (deps: { payment: Payment }) => Promise<void>",
      "export const makeCheckout: MakeCheckout = async (deps) => { await deps.payment.charge(1) }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(run(root), [true])
})

test("a typed const arrow with no parameter is reported", (t) => {
  const root = project(t, {
    [usage]: [
      "type MakeCheckout = () => number",
      "export const makeCheckout: MakeCheckout = () => 1",
      "",
    ].join("\n"),
  })
  assert.deepEqual(run(root), [false, [`${usage}: makeCheckout takes no object parameter`]])
})

test("a named type declared in the usage file fails with that file", (t) => {
  const root = project(t, {
    [usage]: [
      "export type LocalPay = { charge: (amount: number) => Promise<void> }",
      "export function makeCheckout(deps: { payment: LocalPay }) {",
      "  return deps.payment.charge(1)",
      "}",
      "",
    ].join("\n"),
  })
  assert.deepEqual(run(root), [false, [
    injects(usage, "makeCheckout", "payment", "LocalPay", usage),
  ]])
})

test("an inline object type is reported as an unnamed type", (t) => {
  const root = project(t, {
    [usage]: [
      "export function makeCheckout(deps: { payment: { id: string } }) {",
      "  return deps.payment.id",
      "}",
      "",
    ].join("\n"),
  })
  assert.deepEqual(run(root), [false, [
    injects(usage, "makeCheckout", "payment", "{ id: string; }", "an unnamed type"),
  ]])
})

test("a make function with no parameter is reported", (t) => {
  const nested = "packages/core/usages/src/domains/checkout/makeCheckout/main.ts"
  const root = project(t, {
    [nested]: "export async function makeCheckout() { return 1 }\n",
  })
  assert.deepEqual(run(root), [false, [`${nested}: makeCheckout takes no object parameter`]])
})

test("several parameters are a non-object parameter", (t) => {
  const root = project(t, {
    [usage]: [
      "export function makeCheckout(deps: { amount: number }, extra: number) {",
      "  return deps.amount + extra",
      "}",
      "",
    ].join("\n"),
  })
  assert.deepEqual(run(root), [false, [`${usage}: makeCheckout takes a non-object parameter`]])
})

test("a non-object parameter is reported", (t) => {
  const root = project(t, {
    [usage]: "export function makeCheckout(amount: number) { return amount }\n",
  })
  assert.deepEqual(run(root), [false, [`${usage}: makeCheckout takes a non-object parameter`]])
})

test("an object type with no properties is a non-object parameter", (t) => {
  const root = project(t, {
    [usage]: "export function makeCheckout(deps: {}) { return 1 }\n",
  })
  assert.deepEqual(run(root), [false, [`${usage}: makeCheckout takes a non-object parameter`]])
})

test("an unexported make function and a non-make export are ignored", (t) => {
  const root = project(t, {
    [usage]: [
      "function makeHidden() { return 1 }",
      "export function buildCheckout() { return 1 }",
      "export function makeCheckout(deps: { amount: number }) { return deps.amount }",
      "",
    ].join("\n"),
  })
  assert.deepEqual(run(root), [true])
})

test("usageFolders changes which tree is scanned", (t) => {
  const core = "packages/core/usages/src/makeCore.ts"
  const custom = "packages/custom/src/nested/makeCustom.ts"
  const root = project(t, {
    [core]: "export function makeCore() { return 1 }\n",
    [custom]: "export function makeCustom() { return 1 }\n",
  })
  assert.deepEqual(run(root), [false, [`${core}: makeCore takes no object parameter`]])
  assert.deepEqual(run(root, { usageFolders: ["packages/custom/"] }), [false, [
    `${custom}: makeCustom takes no object parameter`,
  ]])
})

test("a project without tsconfig.json passes", (t) => {
  const root = writeProject(t, {
    [usage]: "export function makeCheckout() { return 1 }\n",
  })
  assert.deepEqual(run(root), [true])
})
