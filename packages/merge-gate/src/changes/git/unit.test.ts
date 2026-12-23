import assert from "node:assert/strict"
import { test } from "node:test"
import { gitSucceeds } from "./main.ts"

test("gitSucceeds is a function", () => {
  assert.equal(typeof gitSucceeds, "function")
})
