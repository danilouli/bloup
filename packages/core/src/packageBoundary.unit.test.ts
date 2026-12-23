import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"

const SPECIFIER =
  /(?:\bfrom|\bimport(?!\s*\{|\s*type\s*\{)|\bimport\s*\(|\brequire\s*\()\s*["']([^"']+)["']/g

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const srcDir = path.join(pkgDir, "src")
const boundarySelf = "packageBoundary.unit.test.ts"

function siblingSpecifier(specifier: string): boolean {
  if (specifier.startsWith("@bloupdev/") && specifier !== "@bloupdev/core") return true
  if (specifier.includes("ts-recommended") || specifier.includes("ts-fullstack") || specifier.includes("merge-gate")) return true
  return specifier === "@bloup/recipes" || specifier.startsWith("@bloup/recipes/")
}

export function recipeImportProblems(files: readonly { path: string; text: string }[]): string[] {
  const problems: string[] = []
  for (const file of files) {
    for (const match of file.text.matchAll(SPECIFIER)) {
      const specifier = match[1]
      if (siblingSpecifier(specifier)) problems.push(`${file.path}: ${specifier}`)
    }
  }
  return problems
}

function dependencyProblems(manifest: Record<string, unknown>, label: string): string[] {
  const problems: string[] = []
  for (const field of ["dependencies", "devDependencies", "peerDependencies"] as const) {
    const deps = manifest[field]
    if (typeof deps !== "object" || deps === null) continue
    for (const name of Object.keys(deps)) {
      if (siblingSpecifier(name)) problems.push(`${label}: ${field} ${name}`)
    }
  }
  return problems
}

test("a forbidden specifier is reported", () => {
  assert.deepEqual(
    recipeImportProblems([{ path: "a.ts", text: 'import x from "@bloupdev/ts-recommended"' }]),
    ["a.ts: @bloupdev/ts-recommended"],
  )
  assert.deepEqual(
    recipeImportProblems([{ path: "b.ts", text: 'const m = await import("../../ts-recommended/src/index.ts")' }]),
    ["b.ts: ../../ts-recommended/src/index.ts"],
  )
})

test("an allowed specifier is not reported", () => {
  assert.deepEqual(recipeImportProblems([{ path: "c.ts", text: 'import type { Trait } from "../contracts.ts"' }]), [])
  assert.deepEqual(recipeImportProblems([{ path: "d.ts", text: 'import { x } from "@bloupdev/core"' }]), [])
})

test("core sources do not import any recipe or merge-gate package", () => {
  const files: { path: string; text: string }[] = []
  for (const entry of readdirSync(srcDir, { recursive: true, encoding: "utf8" })) {
    if (!entry.endsWith(".ts") || entry.endsWith(boundarySelf)) continue
    files.push({ path: entry, text: readFileSync(path.join(srcDir, entry), "utf8") })
  }
  assert.deepEqual(recipeImportProblems(files), [])
})

test("core manifest keeps the zero-sibling boundary", () => {
  const manifest = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8")) as Record<string, unknown>
  assert.equal(manifest.name, "@bloupdev/core")
  assert.deepEqual(dependencyProblems(manifest, "package.json"), [])
})
