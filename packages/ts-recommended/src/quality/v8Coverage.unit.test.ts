import assert from "node:assert/strict"
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import { pathToFileURL } from "node:url"
import { writeProject } from "../testing/writeProject.ts"
import { coverageReportFromV8, fileCoverage } from "../index.ts"

type V8Range = { startOffset: number; endOffset: number; count: number }
type V8Function = { ranges: V8Range[]; isBlockCoverage?: boolean }
type V8Script = { url?: string; functions?: V8Function[] }

function range(startOffset: number, endOffset: number, count: number): V8Range {
  return { startOffset, endOffset, count }
}

function writeDump(root: string, name: string, scripts: V8Script[]): void {
  const dir = path.join(root, "cov")
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, name), `${JSON.stringify({ result: scripts })}\n`)
}

function project(t: TestContext, files: Record<string, string>): string {
  return writeProject(t, files)
}

test("a range marks the source lines it spans and keeps the highest count", (t) => {
  const source = "alpha\nbeta\ngamma\n"
  const root = project(t, { "sample.ts": source, "cov/notes.txt": "{" })
  const file = path.join(root, "sample.ts")
  const beta = source.indexOf("beta")
  const gamma = source.indexOf("gamma")
  writeDump(root, "one.json", [{
    url: pathToFileURL(file).href,
    functions: [{
      ranges: [
        range(0, beta, 1),
        range(beta, beta + 4, 0),
        range(beta, beta + 4, 4),
        range(gamma, gamma + 5, 0),
      ],
    }],
  }])
  const report = coverageReportFromV8(path.join(root, "cov"), root)
  assert.deepEqual(report[file]?.lines, { "1": 1, "2": 4, "3": 0 })
  assert.deepEqual(fileCoverage(report, file), { lines: 66.7, branches: 100 })
})

test("block ranges become branch groups and a second dump merges into the same file", (t) => {
  const root = project(t, { "sample.ts": "export const value = 1\n", "other.ts": "export const other = 0\n" })
  const file = path.join(root, "sample.ts")
  const other = path.join(root, "other.ts")
  const hit = range(0, 1, 1)
  const miss = range(0, 1, 0)
  writeDump(root, "a.json", [{
    url: file,
    functions: [
      { isBlockCoverage: false, ranges: [hit, miss] },
      { isBlockCoverage: true, ranges: [hit] },
      { isBlockCoverage: true, ranges: [hit, miss] },
    ],
  }])
  writeDump(root, "b.json", [
    { url: pathToFileURL(file).href, functions: [{ isBlockCoverage: true, ranges: [hit, hit] }] },
    { url: pathToFileURL(other).href, functions: [{ ranges: [miss] }] },
  ])
  const report = coverageReportFromV8(path.join(root, "cov"), root)
  assert.deepEqual(report[file]?.branches, [[1, 0], [1]])
  assert.deepEqual(fileCoverage(report, file), { lines: 100, branches: 66.7 })
  assert.deepEqual(fileCoverage(report, other), { lines: 0, branches: 100 })
})

test("a missing source, an ignored url, and a path absent from the report are uncovered", (t) => {
  const root = project(t, { "present.ts": "export const value = 1\n" })
  const present = path.join(root, "present.ts")
  const missing = path.join(root, "missing.ts")
  writeDump(root, "coverage.json", [
    { url: pathToFileURL(missing).href, functions: [{ ranges: [range(0, 1, 1)] }] },
    { url: "node:internal", functions: [{ ranges: [range(0, 1, 1)] }] },
    { url: "", functions: [{ ranges: [range(0, 1, 1)] }] },
    { functions: [{ ranges: [range(0, 1, 1)] }] },
    { url: "rel.ts" },
  ])
  const report = coverageReportFromV8(path.join(root, "cov"), root)
  assert.deepEqual(report, {})
  assert.deepEqual(fileCoverage(report, present), { lines: 0, branches: 0 })
  assert.deepEqual(fileCoverage(report, missing), { lines: 0, branches: 0 })
})

test("an empty file and a relative script url are fully covered", (t) => {
  const root = project(t, { "empty.ts": "", "rel.ts": "export const value = 1\n" })
  const empty = path.join(root, "empty.ts")
  const rel = path.join(root, "rel.ts")
  writeDump(root, "coverage.json", [
    { url: empty, functions: [{ ranges: [range(0, 0, 0)] }] },
    { url: "rel.ts", functions: [{ ranges: [range(0, 1, 2)] }] },
  ])
  const report = coverageReportFromV8(path.join(root, "cov"), root)
  assert.deepEqual(report[empty], { lines: {}, branches: [] })
  assert.deepEqual(fileCoverage(report, empty), { lines: 100, branches: 100 })
  assert.equal(report[rel]?.lines["1"], 2)
  assert.deepEqual(fileCoverage(report, rel), { lines: 100, branches: 100 })
})

test("a symlinked path uses the report entry stored at the real path", (t) => {
  const root = project(t, { "main.ts": "export const value = 1\n" })
  const real = path.join(root, "main.ts")
  const link = path.join(root, "linked.ts")
  symlinkSync(real, link)
  const report = { [realpathSync(real)]: { lines: { "1": 1 }, branches: [] as number[][] } }
  assert.deepEqual(fileCoverage(report, link), { lines: 100, branches: 100 })
  assert.deepEqual(fileCoverage(report, path.join(root, "absent.ts")), { lines: 0, branches: 0 })
})

test("a wider script range leaves an uncalled function uncovered", (t) => {
  const source = "export function dead(): string {\n  return \"no\"\n}\nexport const live = 1\n"
  const root = project(t, { "sample.ts": source })
  const file = path.join(root, "sample.ts")
  writeDump(root, "coverage.json", [{
    url: pathToFileURL(file).href,
    functions: [
      { ranges: [range(0, source.length, 1)] },
      { ranges: [range(source.indexOf("function dead"), source.indexOf("export const live"), 0)] },
    ],
  }])
  const report = coverageReportFromV8(path.join(root, "cov"), root)
  assert.equal(report[file]?.lines["2"], 0)
  assert.equal(report[file]?.lines["3"], 0)
  assert.equal(report[file]?.lines["4"], 1)
  const measured = fileCoverage(report, file)
  assert.ok(measured.lines < 100)
  assert.equal(measured.branches, 100)
})

test("a covered function keeps the innermost count and reports lines 100", (t) => {
  const source = "export function live(): string {\n  return \"yes\"\n}\n"
  const root = project(t, { "sample.ts": source })
  const file = path.join(root, "sample.ts")
  writeDump(root, "coverage.json", [{
    url: pathToFileURL(file).href,
    functions: [
      { ranges: [range(0, source.length, 4)] },
      { ranges: [range(source.indexOf("function live"), source.length, 2)] },
    ],
  }])
  const report = coverageReportFromV8(path.join(root, "cov"), root)
  assert.equal(report[file]?.lines["2"], 2)
  assert.deepEqual(fileCoverage(report, file), { lines: 100, branches: 100 })
})

test("equal spans keep the larger count instead of a wider range", (t) => {
  const source = "aaaa\nbbbb\n"
  const root = project(t, { "sample.ts": source })
  const file = path.join(root, "sample.ts")
  writeDump(root, "coverage.json", [{
    url: pathToFileURL(file).href,
    functions: [{
      ranges: [
        range(0, source.length, 9),
        range(5, source.length, 0),
        range(5, source.length, 3),
      ],
    }],
  }])
  const report = coverageReportFromV8(path.join(root, "cov"), root)
  assert.deepEqual(report[file]?.lines, { "1": 9, "2": 3 })
  assert.deepEqual(fileCoverage(report, file), { lines: 100, branches: 100 })
})

test("a missed block uncovers its line and still counts as a missed branch", (t) => {
  const source = "aaaa\nbbbb\n"
  const root = project(t, { "sample.ts": source })
  const file = path.join(root, "sample.ts")
  writeDump(root, "coverage.json", [{
    url: pathToFileURL(file).href,
    functions: [{
      isBlockCoverage: true,
      ranges: [
        range(0, source.length, 1),
        range(5, source.length, 0),
      ],
    }],
  }])
  const report = coverageReportFromV8(path.join(root, "cov"), root)
  assert.deepEqual(report[file]?.lines, { "1": 1, "2": 0 })
  assert.deepEqual(report[file]?.branches, [[1, 0]])
  assert.deepEqual(fileCoverage(report, file), { lines: 50, branches: 50 })
})
