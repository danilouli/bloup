import { git } from "../git/index.ts"

export function treeBlobs(ref: string, cwd: string = process.cwd()): Map<string, string> {
  const entries = git(["ls-tree", "-r", "-z", "--format=%(objectname)%x09%(path)", ref], cwd).split("\0")
  return new Map(entries.filter((entry) => entry !== "").map((entry) => {
    const tab = entry.indexOf("\t")
    return [entry.slice(tab + 1), entry.slice(0, tab)]
  }))
}
