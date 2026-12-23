import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import { atomRan, type RawRange } from "../index.ts"

const entry = "pkg/main.ts"

function project(t: TestContext, source: string): string {
  return writeProject(t, { [entry]: source, "package.json": "{\"type\":\"module\"}\n" })
}

function body(source: string, open: string, close: string): { start: number; end: number } {
  const start = source.indexOf(open)
  return { start, end: source.indexOf(close, start) + close.length }
}

test("an exported function or arrow is covered only when its own range ran", (t) => {
  const fn = "export function answer(): string {\n  return \"yes\"\n}\n"
  const arrow = "export const answer = () => {\n  return \"yes\"\n}\n"
  const named = "function answer(): string {\n  return \"yes\"\n}\nexport { answer }\n"
  for (const source of [fn, arrow, named]) {
    const root = project(t, source)
    const span = body(source, "{", "}")
    const hit: RawRange[] = [{ start: 0, end: source.length, count: 1 }, { start: span.start, end: span.end, count: 1 }]
    const miss: RawRange[] = [{ start: 0, end: source.length, count: 1 }, { start: span.start, end: span.end, count: 0 }]
    assert.equal(atomRan({ root, entry, executionKind: "logic", ranges: hit }), true)
    assert.equal(atomRan({ root, entry, executionKind: "logic", ranges: miss }), false)
  }
})

test("a typed arrow uses the exported function body, not the module range", (t) => {
  const source = "export const answer: () => string = () => \"yes\"\n"
  const root = project(t, source)
  const span = body(source, "\"yes\"", "\"yes\"")
  const arrowStart = source.lastIndexOf("()")
  const hit: RawRange[] = [
    { start: 0, end: source.length, count: 1 },
    { start: arrowStart, end: source.length, count: 1 },
  ]
  const miss: RawRange[] = [
    { start: 0, end: source.length, count: 1 },
    { start: arrowStart, end: source.length, count: 0 },
  ]
  assert.equal(span.start > arrowStart, true)
  assert.equal(atomRan({ root, entry, executionKind: "logic", ranges: hit }), true)
  assert.equal(atomRan({ root, entry, executionKind: "logic", ranges: miss }), false)
})

test("a logic file with no exported function falls back to any covered range", (t) => {
  const source = "export const value = 1\n"
  const root = project(t, source)
  const hit: RawRange[] = [{ start: 0, end: source.length, count: 1 }]
  const miss: RawRange[] = [{ start: 0, end: source.length, count: 0 }]
  assert.equal(atomRan({ root, entry, executionKind: "logic", ranges: hit }), true)
  assert.equal(atomRan({ root, entry, executionKind: "logic", ranges: miss }), false)
  assert.equal(atomRan({ root, entry, executionKind: "logic", ranges: [] }), false)
})

test("a data or none atom counts any covered range", (t) => {
  const source = "export function answer(): string {\n  return \"yes\"\n}\n"
  const root = project(t, source)
  const span = body(source, "{", "}")
  const moduleOnly: RawRange[] = [{ start: 0, end: source.length, count: 1 }, { start: span.start, end: span.end, count: 0 }]
  const quiet: RawRange[] = [{ start: 0, end: source.length, count: 0 }]
  assert.equal(atomRan({ root, entry, executionKind: "logic", ranges: moduleOnly }), false)
  assert.equal(atomRan({ root, entry, executionKind: "data", ranges: moduleOnly }), true)
  assert.equal(atomRan({ root, entry, executionKind: "none", ranges: moduleOnly }), true)
  assert.equal(atomRan({ root, entry, executionKind: "data", ranges: quiet }), false)
})
