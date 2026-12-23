import assert from "node:assert/strict"
import { test } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import { matchIgnored } from "./matchIgnored.ts"

test(".git and everything inside it are always ignored", (t) => {
  const isIgnored = matchIgnored(writeProject(t, { ".git/HEAD": "ref", "src/a.ts": "" }))
  assert.equal(isIgnored(".git"), ".git")
  assert.equal(isIgnored(".git/HEAD"), ".git")
  assert.equal(isIgnored(".gitignore"), undefined)
  assert.equal(isIgnored("src/a.ts"), undefined)
})

test("a path matched by .gitignore names .gitignore", (t) => {
  const isIgnored = matchIgnored(writeProject(t, { ".gitignore": "node_modules/\n*.log\n", "node_modules/x/index.js": "" }))
  assert.equal(isIgnored("node_modules"), ".gitignore")
  assert.equal(isIgnored("node_modules/x/index.js"), ".gitignore")
  assert.equal(isIgnored("build.log"), ".gitignore")
})

test(".bloupignore adds patterns on top of .gitignore", (t) => {
  const isIgnored = matchIgnored(writeProject(t, {
    ".gitignore": "dist/\n",
    ".bloupignore": "secret/\n",
    "src/secret/key.ts": "",
  }))
  assert.equal(isIgnored("dist/a.js"), ".gitignore")
  assert.equal(isIgnored("src/secret"), ".bloupignore")
  assert.equal(isIgnored("src/secret/key.ts"), ".bloupignore")
  assert.equal(isIgnored("src/a.ts"), undefined)
})

test("when both files match, .gitignore is named", (t) => {
  const isIgnored = matchIgnored(writeProject(t, { ".gitignore": "*.tmp\n", ".bloupignore": "*.tmp\n" }))
  assert.equal(isIgnored("a.tmp"), ".gitignore")
})

test("a folder-only pattern matches the folder, not a file of that name", (t) => {
  const isIgnored = matchIgnored(writeProject(t, { ".bloupignore": "cache/\n", "cache/a.json": "", "lib/cache": "" }))
  assert.equal(isIgnored("cache"), ".bloupignore")
  assert.equal(isIgnored("lib/cache"), undefined)
})

test("missing ignore files ignore nothing but .git", (t) => {
  const isIgnored = matchIgnored(writeProject(t, { "src/a.ts": "" }))
  assert.equal(isIgnored("src"), undefined)
  assert.equal(isIgnored("src/a.ts"), undefined)
})
