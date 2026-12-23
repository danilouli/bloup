import { createHash } from "node:crypto"
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { beforeEach } from "node:test"

export const traceDirVariable = "BLOUP_TEST_TRACE_DIR"

export function tracePath(traceDir: string, testFile: string): string {
  return path.join(traceDir, createHash("sha256").update(testFile).digest("hex").slice(0, 16))
}

export function traceRunningTest(env: NodeJS.ProcessEnv = process.env): void {
  const traceDir = env[traceDirVariable]
  if (traceDir === undefined || env.NODE_TEST_CONTEXT === undefined) return
  mkdirSync(traceDir, { recursive: true })
  beforeEach((t) => {
    if (t.filePath !== undefined) writeFileSync(tracePath(traceDir, t.filePath), t.fullName)
  })
}
