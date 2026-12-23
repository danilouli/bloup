import assert from "node:assert/strict"
import { test } from "node:test"
import { matchesPattern } from "./main.ts"

test("an exact pattern matches only that path", () => {
  assert.equal(matchesPattern("package.json", ["package.json"]), true)
  assert.equal(matchesPattern("packages/core/package.json", ["package.json"]), false)
  assert.equal(matchesPattern("package-json", ["package.json"]), false)
})

test("a double star crosses folders and a single star stays in one segment", () => {
  assert.equal(matchesPattern("sdlc/src/index.ts", ["sdlc/**"]), true)
  assert.equal(matchesPattern("sdlc", ["sdlc/**"]), false)
  assert.equal(matchesPattern(".agents/skills/bloup-flow/SKILL.md", [".agents/skills/bloup-*/**"]), true)
  assert.equal(matchesPattern(".agents/skills/mine/SKILL.md", [".agents/skills/bloup-*/**"]), false)
  assert.equal(matchesPattern("packages/a/b/ruleset.json", ["packages/*/ruleset.json"]), false)
})

test("a leading double star folder also matches the root level", () => {
  assert.equal(matchesPattern("packages/core/ruleset.json", ["packages/**/ruleset.json"]), true)
  assert.equal(matchesPattern("packages/ruleset.json", ["packages/**/ruleset.json"]), true)
  assert.equal(matchesPattern("packages/libs/store/ruleset.json", ["packages/**/ruleset.json"]), true)
})

test("no pattern means nothing matches", () => {
  assert.equal(matchesPattern("anything", []), false)
})
