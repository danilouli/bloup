import { matchesPattern } from "../../workflowConfig/index.ts"
import { git } from "../git/index.ts"

function branchName(ref: string): string {
  return ref.replace(/^origin\//, "")
}

function candidates(patterns: readonly string[], cwd: string): string[] {
  const current = git(["rev-parse", "--abbrev-ref", "HEAD"], cwd).trim()
  return git(["for-each-ref", "--format=%(refname:short)", "refs/remotes/origin", "refs/heads"], cwd)
    .split("\n")
    .filter((ref) => ref !== "" && ref !== current && branchName(ref) !== current)
    .filter((ref) => matchesPattern(branchName(ref), patterns))
}

function distance(ref: string, cwd: string): { base: string; ahead: number } {
  const base = git(["merge-base", "HEAD", ref], cwd).trim()
  const ahead = Number(git(["rev-list", "--count", `${base}..HEAD`], cwd).trim())
  return { base, ahead }
}

export function pickForkBase(forks: readonly { base: string; ahead: number }[]): string {
  return forks.reduce((best, fork) => fork.ahead < best.ahead ? fork : best).base
}

export function resolveBase(patterns: readonly string[], cwd: string = process.cwd()): string {
  const override = process.env.BLOUP_BASE_REF
  if (override !== undefined && override !== "") return git(["rev-parse", override], cwd).trim()
  const forks = candidates(patterns, cwd).map((ref) => distance(ref, cwd))
  if (forks.length === 0) {
    throw new Error(`No branch matching ${patterns.join(", ")} to diff against; set BLOUP_BASE_REF`)
  }
  return pickForkBase(forks)
}
