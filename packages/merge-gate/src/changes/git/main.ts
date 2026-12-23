import { spawnSync } from "node:child_process"

export function git(args: readonly string[], cwd: string = process.cwd()): string {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr || result.error?.message || "unknown error"}`)
  }
  return result.stdout
}

export function gitSucceeds(args: readonly string[], cwd: string = process.cwd()): boolean {
  return spawnSync("git", args, { cwd, encoding: "utf8" }).status === 0
}
