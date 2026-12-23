#!/usr/bin/env node
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"

const packages = [
  "packages/core",
  "packages/ts-recommended",
  "packages/vue",
  "packages/ts-fullstack-webapp",
  "packages/ts-fullstack-webapp-nuxt",
  "packages/merge-gate",
]

const args = new Set(process.argv.slice(2))
const dryRun = args.has("--dry-run")
const provenance = args.has("--provenance")

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    stdio: options.capture ? "pipe" : "inherit",
    encoding: "utf8",
  })
  if (result.error) throw result.error
  return result
}

function isPublished(name, version) {
  const check = run("npm", ["view", `${name}@${version}`, "version"], { capture: true })
  return check.status === 0 && check.stdout.trim() === version
}

function manifestOf(dir) {
  return JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"))
}

console.log("Building all @bloupdev packages...")
const build = run("npm", ["run", "build"])
if (build.status !== 0) process.exit(build.status ?? 1)

for (const dir of packages) {
  const { name, version } = manifestOf(dir)
  if (!dryRun && isPublished(name, version)) {
    console.log(`skip ${name}@${version} (already published)`)
    continue
  }
  const publishArgs = ["publish", "-w", name, "--access", "public"]
  if (dryRun) publishArgs.push("--dry-run")
  if (provenance) publishArgs.push("--provenance")
  console.log(`${dryRun ? "dry-run" : "publish"} ${name}@${version}`)
  const result = run("npm", publishArgs)
  if (result.status !== 0) process.exit(result.status ?? 1)
}

console.log(dryRun ? "Dry-run complete." : "All @bloupdev packages published.")
