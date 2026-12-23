import { existsSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import ignore, { type Ignore } from "ignore"
import type { IsIgnored } from "../contracts.ts"

function readRules(root: string, file: string): string {
  const absolute = path.join(root, file)
  return existsSync(absolute) ? readFileSync(absolute, "utf8") : ""
}

function isFolder(root: string, file: string): boolean {
  const absolute = path.join(root, file)
  return existsSync(absolute) && statSync(absolute).isDirectory()
}

function inGit(file: string): boolean {
  return file === ".git" || file.startsWith(".git/")
}

export function matchIgnored(root: string): IsIgnored {
  const gitignore = readRules(root, ".gitignore")
  const git: Ignore = ignore().add(gitignore)
  const bloup: Ignore = ignore().add(gitignore).add(readRules(root, ".bloupignore"))
  return (file) => {
    if (inGit(file)) return ".git"
    const candidate = isFolder(root, file) ? `${file}/` : file
    if (git.ignores(candidate)) return ".gitignore"
    if (bloup.ignores(candidate)) return ".bloupignore"
    return undefined
  }
}
