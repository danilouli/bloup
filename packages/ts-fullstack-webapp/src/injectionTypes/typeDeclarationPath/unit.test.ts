import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import ts from "typescript"
import { workspaceTypeProgram } from "../workspaceTypeProgram/index.ts"
import { typeDeclarationPath, typeDisplayName } from "./main.ts"

function write(root: string, relative: string, text: string): void {
  const absolute = path.join(root, relative)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, text)
}

function load(t: import("node:test").TestContext, files: Record<string, string>) {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-tdp-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  write(root, "tsconfig.json", JSON.stringify({
    compilerOptions: { strict: true, module: "ESNext", moduleResolution: "bundler", target: "ES2022", noEmit: true },
    include: ["packages/**/*.ts"],
  }))
  for (const [relative, text] of Object.entries(files)) write(root, relative, text)
  const loaded = workspaceTypeProgram(root)
  assert.ok(loaded !== null)
  return { root, loaded }
}

function aliasIn(loaded: NonNullable<ReturnType<typeof workspaceTypeProgram>>, root: string, file: string, name: string) {
  const source = loaded.program.getSourceFile(path.join(root, file))
  assert.ok(source !== undefined)
  const alias = source.statements.find((stmt): stmt is ts.TypeAliasDeclaration =>
    ts.isTypeAliasDeclaration(stmt) && stmt.name.text === name)
  assert.ok(alias !== undefined)
  return alias
}

test("a domain type alias and interface resolve to their declaration files", (t) => {
  const { root, loaded } = load(t, {
    "packages/core/domain/src/payment.type.ts": "export type Payment = { charge: () => void }\n",
    "packages/core/domain/src/repo.type.ts": "export interface Repository { load: () => string }\n",
    "packages/core/domain/src/use.ts": [
      "import type { Payment } from \"./payment.type.ts\"",
      "import type { Repository } from \"./repo.type.ts\"",
      "export type Hold = Payment",
      "export type Store = Repository",
      "",
    ].join("\n"),
  })
  const hold = aliasIn(loaded, root, "packages/core/domain/src/use.ts", "Hold")
  const store = aliasIn(loaded, root, "packages/core/domain/src/use.ts", "Store")
  const payment = loaded.checker.getTypeFromTypeNode(hold.type)
  const repository = loaded.checker.getTypeFromTypeNode(store.type)
  assert.equal(typeDeclarationPath(root, payment), "packages/core/domain/src/payment.type.ts")
  assert.equal(typeDisplayName(loaded.checker, payment), "Payment")
  assert.equal(typeDeclarationPath(root, repository), "packages/core/domain/src/repo.type.ts")
  assert.equal(typeDisplayName(loaded.checker, repository), "Repository")
})

test("primitives, nested type literals, and lib types have no package declaration path", (t) => {
  const { root, loaded } = load(t, {
    "packages/a.ts": [
      "export type N = number",
      "export type Wrap = { nested: { x: number } }",
      "export type Clock = Date",
      "",
    ].join("\n"),
  })
  const byName = (name: string) => {
    const alias = aliasIn(loaded, root, "packages/a.ts", name)
    return loaded.checker.getTypeFromTypeNode(alias.type)
  }
  const wrap = byName("Wrap")
  const nested = wrap.getProperty("nested")
  assert.ok(nested !== undefined)
  const nestedType = loaded.checker.getTypeOfSymbolAtLocation(nested, nested.valueDeclaration ?? aliasIn(loaded, root, "packages/a.ts", "Wrap"))
  assert.equal(typeDeclarationPath(root, byName("N")), null)
  assert.equal(typeDeclarationPath(root, nestedType), null)
  assert.equal(typeDeclarationPath(root, byName("Clock")), null)
  assert.equal(typeDisplayName(loaded.checker, byName("N")), "number")
})
