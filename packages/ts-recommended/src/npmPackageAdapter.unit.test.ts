import assert from "node:assert/strict"
import { test } from "node:test"
import { createNpmPackageAdapter, firstPublishedMsFromNpm } from "./npmPackageAdapter.ts"

test("firstPublishedMsFromNpm picks the earliest version timestamp", () => {
  const earliest = firstPublishedMsFromNpm({
    created: "2024-01-01T00:00:00.000Z",
    modified: "2026-01-01T00:00:00.000Z",
    "1.0.0": "2024-02-01T00:00:00.000Z",
    "0.1.0": "2023-12-01T00:00:00.000Z",
  })
  assert.equal(earliest, Date.parse("2023-12-01T00:00:00.000Z"))
})

test("createNpmPackageAdapter reads package.json manifests, lockfile, registry age, and local packages", async () => {
  const files: Record<string, string> = {
    "package.json": JSON.stringify({ dependencies: { ignore: "^7.0.0", "@demo/lib": "workspace:*" } }),
    "package-lock.json": JSON.stringify({ packages: { "node_modules/ignore": { version: "7.0.14" } } }),
  }
  const adapter = createNpmPackageAdapter({
    git: (args) => {
      if (args[0] === "ls-tree") return "package.json\n"
      const key = args[1]?.split(":")[1] ?? ""
      if (!(key in files)) throw new Error("missing")
      return files[key]!
    },
    fetch: async () => new Response(JSON.stringify({ time: { "1.0.0": "2020-01-01T00:00:00.000Z" } }), { status: 200 }),
    localScopes: ["@demo/"],
    includeLockfile: true,
  })
  assert.deepEqual(adapter.readDependencies("HEAD"), [
    { name: "ignore", version: "^7.0.0", location: "package.json" },
    { name: "@demo/lib", version: "workspace:*", location: "package.json" },
    { name: "ignore", version: "7.0.14", location: "package-lock.json" },
  ])
  assert.equal(await adapter.firstPublishedMs("ignore"), Date.parse("2020-01-01T00:00:00.000Z"))
  assert.equal(adapter.isLocal("@demo/lib", "^1.0.0"), true)
  assert.equal(adapter.isLocal("other", "workspace:*"), true)
  assert.equal(adapter.isLocal("ignore", "^7.0.0"), false)
})
