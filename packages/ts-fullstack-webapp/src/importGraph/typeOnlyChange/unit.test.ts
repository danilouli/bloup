import assert from "node:assert/strict"
import { test } from "node:test"
import { typeOnlyChange } from "./main.ts"

test("identical emitted JavaScript is a type-only change", () => {
  const before = [
    "export type Size = \"sm\" | \"lg\"",
    "export function label(size: Size): string { return size }",
    "",
  ].join("\n")
  const after = [
    "export type Size = \"sm\" | \"md\" | \"lg\"",
    "export function label(size: Size): string { return size }",
    "",
  ].join("\n")
  assert.equal(typeOnlyChange(before, after), true)
})

test("a value change is not type-only", () => {
  const before = "export function label(): string { return \"sm\" }\n"
  const after = "export function label(): string { return \"lg\" }\n"
  assert.equal(typeOnlyChange(before, after), false)
})

test("adding a runtime statement is not type-only", () => {
  const before = "export function label(): string { return \"sm\" }\n"
  const after = [
    "export function label(): string {",
    "  console.log(\"label\")",
    "  return \"sm\"",
    "}",
    "",
  ].join("\n")
  assert.equal(typeOnlyChange(before, after), false)
})

test("renaming only a type alias that erases away is type-only", () => {
  const before = "export type A = number\nexport const n: A = 1\n"
  const after = "export type B = number\nexport const n: B = 1\n"
  assert.equal(typeOnlyChange(before, after), true)
})

test("differing comments alone are type-only", () => {
  const before = "// keep\nexport const n = 1\n"
  const after = "// drop\nexport const n = 1\n"
  assert.equal(typeOnlyChange(before, after), true)
})
