import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import ts from "typescript"
import { workspaceTypeProgram } from "../workspaceTypeProgram/index.ts"
import {
  isObjectOrFunctionType,
  isPrimitiveAlias,
  typesMutuallyAssignable,
} from "./main.ts"

function write(root: string, relative: string, text: string): void {
  const absolute = path.join(root, relative)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, text)
}

function fixture(t: import("node:test").TestContext, source: string): {
  checker: ts.TypeChecker
  typeOf: (name: string) => ts.Type
} {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-tma-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  write(root, "tsconfig.json", JSON.stringify({
    compilerOptions: { strict: true, module: "ESNext", moduleResolution: "bundler", target: "ES2022", noEmit: true },
    include: ["packages/**/*.ts"],
  }))
  write(root, "packages/types.ts", source)
  const loaded = workspaceTypeProgram(root)
  assert.ok(loaded !== null)
  const file = loaded.program.getSourceFile(path.join(root, "packages/types.ts"))
  assert.ok(file !== undefined)
  return {
    checker: loaded.checker,
    typeOf: (name: string) => {
      const alias = file.statements.find((stmt): stmt is ts.TypeAliasDeclaration =>
        ts.isTypeAliasDeclaration(stmt) && stmt.name.text === name)
      assert.ok(alias !== undefined)
      return loaded.checker.getTypeAtLocation(alias.name)
    },
  }
}

test("matching shapes are mutually assignable; one-way assignability is not", (t) => {
  const { checker, typeOf } = fixture(t, [
    "export type A = (s: readonly string[]) => Promise<readonly string[]>",
    "export type B = (s: readonly string[]) => Promise<readonly string[]>",
    "export type Wide = { a: number }",
    "export type Narrow = { a: number; b: string }",
    "",
  ].join("\n"))
  assert.equal(typesMutuallyAssignable(checker, typeOf("A"), typeOf("B")), true)
  assert.equal(typesMutuallyAssignable(checker, typeOf("Wide"), typeOf("Narrow")), false)
  assert.equal(checker.isTypeAssignableTo(typeOf("Narrow"), typeOf("Wide")), true)
})

test("string and literal-union aliases are primitive; unknown is not an object type", (t) => {
  const { typeOf } = fixture(t, [
    "export type Id = string",
    "export type Kind = \"open\" | \"closed\"",
    "export type Mystery = unknown",
    "export type Payment = { charge: (n: number) => Promise<void> }",
    "export type Batch = (s: readonly string[]) => Promise<readonly string[]>",
    "",
  ].join("\n"))
  assert.equal(isPrimitiveAlias(typeOf("Id")), true)
  assert.equal(isPrimitiveAlias(typeOf("Kind")), true)
  assert.equal(isPrimitiveAlias(typeOf("Mystery")), false)
  assert.equal(isObjectOrFunctionType(typeOf("Id")), false)
  assert.equal(isObjectOrFunctionType(typeOf("Mystery")), false)
  assert.equal(isObjectOrFunctionType(typeOf("Payment")), true)
  assert.equal(isObjectOrFunctionType(typeOf("Batch")), true)
  assert.equal(typeOf("Payment").getProperties().length, 1)
  assert.equal(typeOf("Batch").getCallSignatures().length, 1)
  assert.equal(typeOf("Batch").getProperties().length, 0)
})
