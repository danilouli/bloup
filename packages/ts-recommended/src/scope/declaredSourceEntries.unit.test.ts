import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import { declaredSourceEntries } from "../index.ts"

function project(t: TestContext, files: Record<string, string>): string {
  return writeProject(t, files)
}

test("returns src exports and bin targets, plus an existing main, sorted and deduplicated", (t) => {
  const root = project(t, {
    "package.json": JSON.stringify({ workspaces: ["packages/*"] }),
    "packages/app/package.json": JSON.stringify({
      exports: {
        ".": "./src/index.ts",
        "./run": { import: "./src/run.ts", default: "./src/run.ts", types: "./dist/run.d.ts" },
        "./dual": ["./src/dual.ts", "./dist/dual.js"],
      },
      bin: { app: "./src/bin.ts", tool: "./dist/tool.js" },
    }),
    "packages/app/src/main.ts": "export {}\n",
    "packages/app/src/index.ts": "export {}\n",
    "packages/lib/package.json": JSON.stringify({
      exports: "./src/main.ts",
      bin: "./src/cli.ts",
    }),
    "packages/lib/src/main.ts": "export {}\n",
    "packages/lib/src/cli.ts": "export {}\n",
    "packages/lib/bin/tool.js": "",
    "packages/extra/package.json": JSON.stringify({ exports: { ".": "src/bare.ts", "./doc": "./README.md" } }),
    "packages/extra/src/bare.ts": "export {}\n",
    "packages/skip/readme.txt": "",
  })
  assert.deepEqual(declaredSourceEntries(root), [
    "packages/app/src/bin.ts",
    "packages/app/src/dual.ts",
    "packages/app/src/index.ts",
    "packages/app/src/main.ts",
    "packages/app/src/run.ts",
    "packages/lib/src/cli.ts",
    "packages/lib/src/main.ts",
  ])
})

test("omits src/main.ts when that file is not on disk", (t) => {
  const root = project(t, {
    "package.json": JSON.stringify({ workspaces: ["packages/only"] }),
    "packages/only/package.json": JSON.stringify({ exports: "./src/index.ts", bin: "./lib/cli.js" }),
    "packages/only/src/index.ts": "export {}\n",
  })
  assert.deepEqual(declaredSourceEntries(root), ["packages/only/src/index.ts"])
})

test("expands a star workspace, keeps a literal workspace, and skips a directory with no manifest", (t) => {
  const root = project(t, {
    "package.json": JSON.stringify({
      workspaces: ["packages/missing/*", "packages/group/*", "vendor/tool"],
    }),
    "packages/group/pkg/package.json": JSON.stringify({ exports: "./src/index.ts" }),
    "packages/group/pkg/src/main.ts": "export {}\n",
    "packages/group/notes/readme.txt": "",
    "vendor/tool/package.json": JSON.stringify({ bin: "./src/cli.ts" }),
    "vendor/tool/src/cli.ts": "export {}\n",
  })
  assert.deepEqual(declaredSourceEntries(root), [
    "packages/group/pkg/src/index.ts",
    "packages/group/pkg/src/main.ts",
    "vendor/tool/src/cli.ts",
  ])
})

test("returns no entries when the root has no workspace list", (t) => {
  const root = project(t, { "package.json": JSON.stringify({ private: true }) })
  assert.deepEqual(declaredSourceEntries(root), [])
})
