import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const srcDir = path.join(pkgDir, "src")

test("@bloupdev/ts-recommended has zero Vue or fullstack dependencies", () => {
  const manifest = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8")) as {
    name?: string
    dependencies?: Record<string, string>
  }
  assert.equal(manifest.name, "@bloupdev/ts-recommended")
  for (const dep of Object.keys(manifest.dependencies ?? {})) {
    assert.equal(dep.includes("vue"), false, `unexpected Vue dependency: ${dep}`)
    assert.equal(dep.includes("fullstack"), false, `unexpected fullstack dependency: ${dep}`)
  }
  for (const entry of readdirSync(srcDir, { recursive: true, encoding: "utf8" })) {
    if (!entry.endsWith(".ts") || entry.endsWith(".unit.test.ts")) continue
    const text = readFileSync(path.join(srcDir, entry), "utf8")
    assert.equal(text.includes("@vue/compiler-sfc"), false, `${entry} imports @vue/compiler-sfc`)
    assert.equal(text.includes("@bloupdev/vue"), false, `${entry} imports @bloupdev/vue`)
    assert.equal(text.includes("@bloupdev/ts-fullstack-webapp"), false, `${entry} imports @bloupdev/ts-fullstack-webapp`)
  }
})
