import { readdirSync, readFileSync, realpathSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

export type CoverageReport = Record<string, { lines: Record<string, number>; branches: number[][] }>

export type CoverageMeasure = { lines: number; branches: number }

type V8Range = { startOffset: number; endOffset: number; count: number }
type V8Function = { ranges: V8Range[]; isBlockCoverage?: boolean }
type V8Script = { url?: string; functions?: V8Function[] }
type LineMark = { count: number; span: number }
type CoverageBuild = { report: CoverageReport; marks: Map<string, Record<string, LineMark>> }

function lineStarts(source: string): number[] {
  const starts = [0]
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === "\n") starts.push(index + 1)
  }
  return starts
}

function lineOf(starts: readonly number[], offset: number): number {
  let low = 0
  let high = starts.length - 1
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (starts[mid]! <= offset) low = mid
    else high = mid - 1
  }
  return low + 1
}

function prefer(current: LineMark | undefined, span: number, count: number): boolean {
  if (current === undefined || span < current.span) return true
  return span === current.span && count > current.count
}

function markLines(lines: Record<string, LineMark>, starts: readonly number[], length: number, range: V8Range): void {
  if (range.endOffset <= range.startOffset || range.startOffset >= length) return
  const atBreak = lineOf(starts, range.startOffset) !== lineOf(starts, range.startOffset + 1)
  const start = atBreak ? range.startOffset + 1 : range.startOffset
  const end = Math.min(range.endOffset, length)
  if (end <= start) return
  const span = range.endOffset - range.startOffset
  const first = lineOf(starts, start)
  const last = lineOf(starts, end - 1)
  for (let line = first; line <= last; line += 1) {
    const key = String(line)
    if (!prefer(lines[key], span, range.count)) continue
    lines[key] = { count: range.count, span }
  }
}

function lineCounts(marks: Record<string, LineMark>): Record<string, number> {
  return Object.fromEntries(Object.entries(marks).map(([line, mark]) => [line, mark.count]))
}

function branchGroups(functions: readonly V8Function[]): number[][] {
  return functions.flatMap((fn) => {
    if (!fn.isBlockCoverage || fn.ranges.length < 2) return []
    return fn.ranges.slice(1).map((range) => (range.count > 0 ? [1] : [1, 0]))
  })
}

export function scriptPath(url: string, cwd: string): string | null {
  if (url.startsWith("file://")) return fileURLToPath(url)
  if (url.startsWith("/")) return url
  if (url.length === 0 || url.startsWith("node:")) return null
  return path.resolve(cwd, url)
}

function readSource(file: string): string | null {
  try {
    return readFileSync(file, "utf8")
  } catch {
    return null
  }
}

function mergeScript(build: CoverageBuild, file: string, source: string, functions: readonly V8Function[]): void {
  const fileMarks = build.marks.get(file) ?? {}
  const starts = lineStarts(source)
  for (const fn of functions) {
    for (const range of fn.ranges) markLines(fileMarks, starts, source.length, range)
  }
  build.marks.set(file, fileMarks)
  const branches = [...(build.report[file]?.branches ?? []), ...branchGroups(functions)]
  build.report[file] = { lines: lineCounts(fileMarks), branches }
}

function ingestScript(build: CoverageBuild, script: V8Script, cwd: string): void {
  if (script.url === undefined || script.functions === undefined) return
  const file = scriptPath(script.url, cwd)
  if (file === null) return
  const source = readSource(file)
  if (source === null) return
  mergeScript(build, file, source, script.functions)
}

export function coverageReportFromV8(dir: string, cwd: string): CoverageReport {
  const build: CoverageBuild = { report: {}, marks: new Map() }
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue
    const payload = JSON.parse(readFileSync(path.join(dir, name), "utf8")) as { result?: V8Script[] }
    for (const script of payload.result ?? []) ingestScript(build, script, cwd)
  }
  return build.report
}

function percent(covered: number, total: number): number {
  if (total === 0) return 100
  return Math.round((covered / total) * 1000) / 10
}

function hitPercent(counts: readonly number[]): number {
  return percent(counts.filter((count) => count > 0).length, counts.length)
}

function measuredKey(report: CoverageReport, file: string): string {
  if (report[file] !== undefined) return file
  try {
    const real = realpathSync(file)
    return report[real] !== undefined ? real : file
  } catch {
    return file
  }
}

export function fileCoverage(report: CoverageReport, file: string): CoverageMeasure {
  const entry = report[measuredKey(report, file)]
  if (entry === undefined) return { lines: 0, branches: 0 }
  return { lines: hitPercent(Object.values(entry.lines)), branches: hitPercent(entry.branches.flat()) }
}
