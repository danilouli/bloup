import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { matchesPattern } from "../../workflowConfig/index.ts"
import { lockedTestPatterns } from "../testScope/index.ts"

const refused = [
  /\.skip\s*\(/,
  /\.todo\s*\(/,
  /\bskip\s*:\s*true\b/,
  /\btodo\s*:\s*true\b/,
]

export function skippedTestProblems(source: string): string[] {
  return refused.some((pattern) => pattern.test(source)) ? ["skipped tests are refused"] : []
}

export function skippedTestFileProblems(files: readonly string[], root: string = process.cwd()): string[] {
  return files.flatMap((file) => {
    if (!matchesPattern(file, lockedTestPatterns)) return []
    const absolute = path.resolve(root, file)
    if (!existsSync(absolute)) return []
    return skippedTestProblems(readFileSync(absolute, "utf8")).map((problem) => `${file}: ${problem}`)
  })
}
