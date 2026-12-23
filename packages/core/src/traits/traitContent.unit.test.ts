import assert from "node:assert/strict"
import { test } from "node:test"
import type { Path } from "../contracts.ts"
import { writeProject } from "../testing/writeProject.ts"
import { traitContent } from "./traitContent.ts"

const scanned: Path[] = [
  { path: "src", type: "folder" },
  { path: "src/cart", type: "folder" },
  { path: "src/cart/index.ts", type: "file" },
  { path: "src/cart/pricing", type: "folder" },
  { path: "src/cart/pricing/quote.ts", type: "file" },
  { path: "src/cart/scenarios.yml", type: "file" },
]

test("a file's content is that file and its text", (t) => {
  const root = writeProject(t, { "src/cart/index.ts": "export {}\n" })
  assert.deepEqual(traitContent(root, { path: "src/cart/index.ts", type: "file" }, scanned), [
    { path: { path: "src/cart/index.ts", type: "file" }, text: "export {}\n" },
  ])
})

test("a folder's content is its direct children, files with text and folders as paths", (t) => {
  const root = writeProject(t, {
    "src/cart/index.ts": "index",
    "src/cart/scenarios.yml": "scenarios: []",
    "src/cart/pricing/quote.ts": "quote",
  })
  assert.deepEqual(traitContent(root, { path: "src/cart", type: "folder" }, scanned), [
    { path: { path: "src/cart/index.ts", type: "file" }, text: "index" },
    { path: { path: "src/cart/pricing", type: "folder" } },
    { path: { path: "src/cart/scenarios.yml", type: "file" }, text: "scenarios: []" },
  ])
})

test("a child missing from the scan, such as an ignored file, is absent", (t) => {
  const root = writeProject(t, { "src/cart/index.ts": "index", "src/cart/scenarios.yml": "", "src/cart/secret.ts": "secret" })
  const content = traitContent(root, { path: "src/cart", type: "folder" }, scanned)
  assert.equal(content.some((entry) => entry.path.path === "src/cart/secret.ts"), false)
})

test("an empty folder has no content", (t) => {
  assert.deepEqual(traitContent(writeProject(t, {}), { path: "src/empty", type: "folder" }, scanned), [])
})
