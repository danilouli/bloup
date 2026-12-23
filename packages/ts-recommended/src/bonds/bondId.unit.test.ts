import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { test } from "node:test"
import { callBond, listenBond, portCallBond, renderBond, storeAccessBond } from "./bondId.ts"

const at = { file: "pkgs/a/main.ts", start: 10, end: 18 }
const endpoint = { from: "pkgs/a", to: "pkgs/b", at }

function identityHash(parts: readonly (string | number)[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex")
}

test("the same fields produce the same hex id", () => {
  const first = callBond(endpoint)
  const second = callBond(endpoint)
  assert.equal(first.id, second.id)
  assert.equal(first.id, identityHash(["pkgs/a", "call", "pkgs/b", "pkgs/a/main.ts", 10, 18, ""]))
  assert.match(first.id, /^[0-9a-f]{64}$/)
})

test("a different span, target, or source file produces a different id", () => {
  const id = callBond(endpoint).id
  assert.notEqual(id, callBond({ ...endpoint, at: { ...at, start: 11 } }).id)
  assert.notEqual(id, callBond({ ...endpoint, at: { ...at, end: 19 } }).id)
  assert.notEqual(id, callBond({ ...endpoint, at: { ...at, file: "pkgs/a/index.ts" } }).id)
  assert.notEqual(id, callBond({ ...endpoint, to: "pkgs/c" }).id)
  assert.notEqual(id, callBond({ ...endpoint, from: "pkgs/z" }).id)
})

test("a different kind produces a different id", () => {
  assert.notEqual(callBond(endpoint).id, renderBond(endpoint).id)
})

test("a different member produces a different id", () => {
  const left = portCallBond({ ...endpoint, member: "cast" })
  const right = portCallBond({ ...endpoint, member: "drop" })
  assert.notEqual(left.id, right.id)
  assert.notEqual(left.id, storeAccessBond({ ...endpoint, member: "cast" }).id)
})

test("a different event produces a different id", () => {
  const left = listenBond({ ...endpoint, event: "open" })
  assert.notEqual(left.id, listenBond({ ...endpoint, event: "close" }).id)
  assert.equal(left.id, identityHash(["pkgs/a", "listen", "pkgs/b", "pkgs/a/main.ts", 10, 18, "open"]))
})

test("each factory returns its kind and metadata", () => {
  assert.equal(callBond(endpoint).kind, "call")
  assert.deepEqual(callBond(endpoint).metadata, {})
  assert.equal(renderBond(endpoint).kind, "render")
  assert.deepEqual(renderBond(endpoint).metadata, {})
  assert.equal(portCallBond({ ...endpoint, member: "cast" }).kind, "port-call")
  assert.deepEqual(portCallBond({ ...endpoint, member: "cast" }).metadata, { member: "cast" })
  assert.equal(storeAccessBond({ ...endpoint, member: "count" }).kind, "store-access")
  assert.deepEqual(storeAccessBond({ ...endpoint, member: "count" }).metadata, { member: "count" })
  assert.equal(listenBond({ ...endpoint, event: "open" }).kind, "listen")
  assert.deepEqual(listenBond({ ...endpoint, event: "open" }).metadata, { event: "open" })
})
