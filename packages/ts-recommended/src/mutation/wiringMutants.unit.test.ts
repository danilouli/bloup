import assert from "node:assert/strict"
import { test } from "node:test"
import ts from "typescript"
import { callBond, listenBond, portCallBond, renderBond, storeAccessBond } from "../bonds/bondId.ts"
import type { Bond } from "../bonds/typing.ts"
import { hashText, mutantId } from "./typescriptMutator.ts"
import type { Mutant } from "./typing.ts"
import { wiringMutants } from "./wiringMutants.ts"

const domain = "src/domains/cart"

type Call = { start: number; end: number; argument?: { start: number; end: number } }

function edited(source: string, file: string, start: number, end: number, replacement: string): Mutant {
  const sourceHash = hashText(source.slice(0, start) + replacement + source.slice(end))
  return { id: mutantId(file, start, end, replacement, sourceHash), atom: domain, file, start, end, replacement, sourceHash }
}

function sorted(mutants: readonly Mutant[]): Mutant[] {
  return [...mutants].sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
}

function oneCall(source: string, file: string, text: string): Call {
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  let found: Call | undefined
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && source.slice(node.getStart(parsed), node.getEnd()) === text) {
      const argument = node.arguments[0]
      found = {
        start: node.getStart(parsed),
        end: node.getEnd(),
        ...(argument === undefined ? {} : { argument: { start: argument.getStart(parsed), end: argument.getEnd() } }),
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(parsed)
  assert.ok(found, `call ${text} not found`)
  return found
}

function produced(bonds: readonly Bond[], sources: ReadonlyMap<string, string>): Mutant[] {
  return wiringMutants({ domain, bonds, sources })
}

function assertMutants(bonds: readonly Bond[], sources: ReadonlyMap<string, string>, expected: readonly Mutant[]): Mutant[] {
  const mutants = produced(bonds, sources)
  assert.deepEqual(mutants, sorted(expected))
  return mutants
}

function source(file: string, text: string): Map<string, string> {
  return new Map([[file, text]])
}

const callFile = `${domain}/charge/main.ts`
const callSource = "export const charge = (cart: Cart) => chargeCard(cart.id)\n"
const callText = "chargeCard(cart.id)"
const call = oneCall(callSource, callFile, callText)
assert.ok(call.argument)
const callArgument = call.argument

const noArgumentFile = `${domain}/clock/main.ts`
const noArgumentSource = "export const now = () => currentTime()\n"
const noArgumentText = "currentTime()"
const noArgument = oneCall(noArgumentSource, noArgumentFile, noArgumentText)

const portFile = `${domain}/cancel/main.ts`
const portSource = "export const cancel = (round: Round) => rounds.cancelRound({ id: round.id })\n"
const portText = "rounds.cancelRound({ id: round.id })"
const port = oneCall(portSource, portFile, portText)
assert.ok(port.argument)
const portArgument = port.argument

const storeFile = `${domain}/result/main.ts`
const storeSource = "export const fail = () => failure(\"no\")\n"
const storeText = "failure(\"no\")"
const storeCall = oneCall(storeSource, storeFile, storeText)
assert.ok(storeCall.argument)
const storeArgument = storeCall.argument

const propertyFile = `${domain}/result/main.ts`
const propertySource = "const planned = result()\nplanned.success\n"
const propertyStart = propertySource.indexOf("planned.success")
const propertyEnd = propertyStart + "planned.success".length

const renderFile = `${domain}/page/main.vue`
const renderSource = "<template>\n  <Child />\n</template>\n"
const renderStart = renderSource.indexOf("<Child")
const renderEnd = renderStart + "<Child".length

const listenFile = `${domain}/page/main.vue`
const listenSource = "<template>\n  <button @click=\"vote(id)\">Vote</button>\n</template>\n"
const listenText = "@click=\"vote(id)\""
const listenStart = listenSource.indexOf(listenText)
const listenEnd = listenStart + listenText.length

test("a call bond drops the call and replaces its first argument", () => {
  const bond = callBond({ from: `${domain}/charge`, to: `${domain}/card`, at: { file: callFile, start: call.start, end: call.end } })
  assertMutants([bond], source(callFile, callSource), [
    edited(callSource, callFile, call.start, call.end, "void 0"),
    edited(callSource, callFile, callArgument.start, callArgument.end, "undefined"),
  ])
})

test("a call without arguments produces only the drop", () => {
  const bond = callBond({ from: `${domain}/clock`, to: `${domain}/time`, at: { file: noArgumentFile, start: noArgument.start, end: noArgument.end } })
  assertMutants([bond], source(noArgumentFile, noArgumentSource), [
    edited(noArgumentSource, noArgumentFile, noArgument.start, noArgument.end, "void 0"),
  ])
})

test("a port-call drops the call and replaces its first argument", () => {
  const bond = portCallBond({
    from: `${domain}/cancel`,
    to: "packages/core/domain/src/domains/decisionRound/decisionRoundRepository.type.ts",
    member: "cancelRound",
    at: { file: portFile, start: port.start, end: port.end },
  })
  assertMutants([bond], source(portFile, portSource), [
    edited(portSource, portFile, port.start, port.end, "void 0"),
    edited(portSource, portFile, portArgument.start, portArgument.end, "undefined"),
  ])
})

test("a store-access call drops the call and replaces its first argument", () => {
  const bond = storeAccessBond({
    from: `${domain}/result`,
    to: "packages/core/extensions/src/domains/result/failure",
    member: "failure",
    at: { file: storeFile, start: storeCall.start, end: storeCall.end },
  })
  assertMutants([bond], source(storeFile, storeSource), [
    edited(storeSource, storeFile, storeCall.start, storeCall.end, "void 0"),
    edited(storeSource, storeFile, storeArgument.start, storeArgument.end, "undefined"),
  ])
})

test("a property store-access drops the member and adds no argument mutant", () => {
  const bond = storeAccessBond({
    from: `${domain}/result`,
    to: `${domain}/result`,
    member: "success",
    at: { file: propertyFile, start: propertyStart, end: propertyEnd },
  })
  assertMutants([bond], source(propertyFile, propertySource), [
    edited(propertySource, propertyFile, propertyStart, propertyEnd, "void 0"),
  ])
})

test("a render bond replaces the child tag with a comment", () => {
  const bond = renderBond({ from: `${domain}/page`, to: `${domain}/child`, at: { file: renderFile, start: renderStart, end: renderEnd } })
  assertMutants([bond], source(renderFile, renderSource), [
    edited(renderSource, renderFile, renderStart, renderEnd, "<!-- -->"),
  ])
})

test("a listen bond removes the attribute", () => {
  const bond = listenBond({
    from: `${domain}/page`,
    to: `${domain}/button`,
    event: "click",
    at: { file: listenFile, start: listenStart, end: listenEnd },
  })
  assertMutants([bond], source(listenFile, listenSource), [
    edited(listenSource, listenFile, listenStart, listenEnd, ""),
  ])
})

test("a bond whose file is absent from sources produces no mutant", () => {
  const bond = callBond({ from: `${domain}/charge`, to: `${domain}/card`, at: { file: callFile, start: call.start, end: call.end } })
  assert.deepEqual(produced([bond], new Map()), [])
  assert.deepEqual(produced([bond], source(`${domain}/other.ts`, callSource)), [])
})

test("two bonds that edit one file to the same text produce one mutant each", () => {
  const bond = callBond({ from: `${domain}/charge`, to: `${domain}/card`, at: { file: callFile, start: call.start, end: call.end } })
  assertMutants([bond, bond], source(callFile, callSource), [
    edited(callSource, callFile, call.start, call.end, "void 0"),
    edited(callSource, callFile, callArgument.start, callArgument.end, "undefined"),
  ])
})

test("mutants are sorted by id", () => {
  const first = callBond({ from: `${domain}/charge`, to: `${domain}/card`, at: { file: callFile, start: call.start, end: call.end } })
  const second = renderBond({ from: `${domain}/page`, to: `${domain}/child`, at: { file: renderFile, start: renderStart, end: renderEnd } })
  const expected = [
    edited(callSource, callFile, call.start, call.end, "void 0"),
    edited(callSource, callFile, callArgument.start, callArgument.end, "undefined"),
    edited(renderSource, renderFile, renderStart, renderEnd, "<!-- -->"),
  ]
  assertMutants([second, first], new Map([[callFile, callSource], [renderFile, renderSource]]), expected)
})
