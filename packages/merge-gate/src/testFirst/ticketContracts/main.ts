import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

function unquote(key: string): string {
  const trimmed = key.trim()
  return /^(["']).*\1$/.test(trimmed) ? trimmed.slice(1, -1) : trimmed
}

export function contractFiles(yaml: string): string[] {
  const lines = yaml.split("\n")
  const start = lines.findIndex((line) => /^files:\s*$/.test(line))
  if (start < 0) return []
  const keys: string[] = []
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break
    const key = /^ {2}([^\s#][^:]*|"[^"]+"|'[^']+'):\s*$/.exec(line)?.[1]
    if (key !== undefined) keys.push(unquote(key))
  }
  return keys
}

export function readContractFiles(ticketDir: string, name: "expect.yml" | "expect-tests.yml"): string[] {
  const file = path.join(ticketDir, name)
  if (!existsSync(file)) throw new Error(`Missing ${name} in ${ticketDir}`)
  return contractFiles(readFileSync(file, "utf8"))
}

export function ticketWorkflow(ticketDir: string): string[] {
  const file = path.join(ticketDir, "desc.yml")
  if (!existsSync(file)) return []
  const text = readFileSync(file, "utf8")
  const inline = /^workflow:\s*\[([^\]]*)\]/m.exec(text)?.[1]
  if (inline !== undefined) return inline.split(",").map((stage) => unquote(stage)).filter((stage) => stage !== "")
  const block = /^workflow:\s*\n((?:\s+-\s*.+\n?)+)/m.exec(text)?.[1] ?? ""
  return block.split("\n").map((line) => unquote(line.replace(/^\s+-\s*/, ""))).filter((stage) => stage !== "")
}
