import assert from "node:assert/strict"
import { test } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import { scanTree } from "./scanTree.ts"

test("every file and folder is listed with its type, sorted by path", (t) => {
  const root = writeProject(t, { "src/cart/apply.ts": "", "src/main.ts": "", "README.md": "", "empty/": "" })
  assert.deepEqual(scanTree(root, () => undefined), [
    { path: "README.md", type: "file" },
    { path: "empty", type: "folder" },
    { path: "src", type: "folder" },
    { path: "src/cart", type: "folder" },
    { path: "src/cart/apply.ts", type: "file" },
    { path: "src/main.ts", type: "file" },
  ])
})

test("an ignored path is absent and an ignored folder is never read", (t) => {
  const root = writeProject(t, { "src/a.ts": "", "src/secret/key.ts": "", "dist/b.js": "" })
  const asked: string[] = []
  const paths = scanTree(root, (file) => {
    asked.push(file)
    return file === "src/secret" || file === "dist" ? ".bloupignore" : undefined
  })
  assert.deepEqual(paths.map((entry) => entry.path), ["src", "src/a.ts"])
  assert.equal(asked.includes("src/secret/key.ts"), false)
  assert.equal(asked.includes("dist/b.js"), false)
})

test("an empty project scans to nothing", (t) => {
  assert.deepEqual(scanTree(writeProject(t, {}), () => undefined), [])
})
