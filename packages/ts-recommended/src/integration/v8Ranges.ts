import { readdirSync, readFileSync, realpathSync } from "node:fs"
import path from "node:path"
import type { SourceSpan } from "../bonds/typing.ts"
import { scriptPath } from "../quality/v8Coverage.ts"

export type RawRange = { start: number; end: number; count: number }

type V8Range = { startOffset: number; endOffset: number; count: number }
type V8Script = { url?: string; functions?: { ranges?: V8Range[] }[] }

export function rangesForFile(coverageDir: string, cwd: string, file: string): RawRange[] {
  const wanted = canonical(path.resolve(cwd, file))
  const found: RawRange[] = []
  for (const name of readdirSync(coverageDir)) {
    if (name.endsWith(".json")) collectDump(found, path.join(coverageDir, name), cwd, wanted)
  }
  return found
}

function collectDump(found: RawRange[], dump: string, cwd: string, wanted: string): void {
  const payload = JSON.parse(readFileSync(dump, "utf8")) as { result?: V8Script[] } | null
  const scripts = payload !== null && typeof payload === "object" ? payload.result ?? [] : []
  for (const script of scripts) collectScript(found, script, cwd, wanted)
}

function collectScript(found: RawRange[], script: V8Script, cwd: string, wanted: string): void {
  if (script.url === undefined || script.functions === undefined) return
  const mapped = scriptPath(script.url, cwd)
  if (mapped === null || canonical(mapped) !== wanted) return
  for (const fn of script.functions) {
    for (const range of fn.ranges ?? []) found.push({ start: range.startOffset, end: range.endOffset, count: range.count })
  }
}

function canonical(file: string): string {
  try {
    return realpathSync(file)
  } catch {
    return path.resolve(file)
  }
}

// The script range covers the whole file. Whether a span ran is the count on the tightest range that contains it.
export function rangeCovers(ranges: readonly RawRange[], span: SourceSpan): boolean {
  const best = tightest(ranges, span)
  return best !== undefined && best.count > 0
}

function tightest(ranges: readonly RawRange[], span: SourceSpan): RawRange | undefined {
  let best: RawRange | undefined
  for (const range of ranges) {
    if (!contains(range, span) || !tighterThan(range, best)) continue
    best = range
  }
  return best
}

function tighterThan(range: RawRange, best: RawRange | undefined): boolean {
  if (best === undefined) return true
  const size = range.end - range.start
  const bestSize = best.end - best.start
  return size < bestSize || (size === bestSize && range.count > best.count)
}

function contains(range: RawRange, span: SourceSpan): boolean {
  return range.start <= span.start && span.end <= range.end
}
