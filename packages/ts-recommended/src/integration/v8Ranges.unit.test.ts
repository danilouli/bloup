import assert from "node:assert/strict"
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import { pathToFileURL } from "node:url"
import { writeProject } from "../testing/writeProject.ts"
import { rangeCovers, rangesForFile, type RawRange } from "../index.ts"

type V8Range = { startOffset: number; endOffset: number; count: number }
type V8Script = { url?: string; functions?: { ranges?: V8Range[] }[] }

function range(startOffset: number, endOffset: number, count: number): V8Range {
  return { startOffset, endOffset, count }
}

function writeDump(root: string, name: string, scripts: V8Script[]): void {
  const dir = path.join(root, "cov")
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, name), `${JSON.stringify({ result: scripts })}\n`)
}

function span(start: number, end: number) {
  return { file: "sample.ts", start, end }
}

test("a covering range is kept for that file and covers its span", (t: TestContext) => {
  const root = writeProject(t, { "sample.ts": "export const value = 1\n", "cov/notes.txt": "skip" })
  const file = path.join(root, "sample.ts")
  writeDump(root, "one.json", [
    { url: pathToFileURL(file).href, functions: [{ ranges: [range(0, 20, 1)] }] },
    { url: "node:internal", functions: [{ ranges: [range(0, 5, 9)] }] },
    { functions: [{ ranges: [range(0, 5, 8)] }] },
    { url: "", functions: [{ ranges: [range(0, 5, 7)] }] },
  ])
  writeDump(root, "two.json", [{ url: "sample.ts", functions: [{ ranges: [range(2, 6, 3)] }] }])
  const ranges = rangesForFile(path.join(root, "cov"), root, "sample.ts")
  assert.ok(ranges.some((item) => item.start === 0 && item.end === 20 && item.count === 1))
  assert.ok(ranges.some((item) => item.start === 2 && item.end === 6 && item.count === 3))
  assert.equal(ranges.some((item) => item.count >= 7), false)
  assert.equal(rangeCovers(ranges, span(2, 6)), true)
  assert.deepEqual(rangesForFile(path.join(root, "cov"), root, file), ranges)
})

test("a zero-count range does not cover, including inside a wider hit", () => {
  const covered = span(4, 8)
  const zero: RawRange[] = [{ start: 4, end: 8, count: 0 }]
  const nested: RawRange[] = [{ start: 0, end: 20, count: 1 }, { start: 4, end: 8, count: 0 }]
  assert.equal(rangeCovers(zero, covered), false)
  assert.equal(rangeCovers(nested, covered), false)
})

test("a partial overlap does not cover the span", () => {
  const covered = span(4, 8)
  assert.equal(rangeCovers([{ start: 0, end: 6, count: 1 }], covered), false)
  assert.equal(rangeCovers([{ start: 5, end: 12, count: 1 }], covered), false)
})

test("a tighter hit covers the span when a wider range missed", () => {
  const ranges: RawRange[] = [{ start: 0, end: 20, count: 0 }, { start: 4, end: 8, count: 2 }]
  assert.equal(rangeCovers(ranges, span(4, 8)), true)
})

test("a missing file has no ranges", (t: TestContext) => {
  const root = writeProject(t, { "sample.ts": "export const value = 1\n" })
  writeDump(root, "coverage.json", [{ url: pathToFileURL(path.join(root, "sample.ts")).href, functions: [{ ranges: [range(0, 4, 1)] }] }])
  assert.deepEqual(rangesForFile(path.join(root, "cov"), root, "missing.ts"), [])
})
