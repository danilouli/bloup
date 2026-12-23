import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import type { FileChange } from "../../changes/index.ts"
import { capabilityDemandProblems, demandSectionProblems } from "./main.ts"

const complete = "# Capability demands\n\n## Why\nSessions must survive restarts.\n\n## What changes\nauth gains login.\n\n## Secrets\n| auth | GITHUB_CLIENT_ID | OAuth app id | GitHub settings |\n"

function change(file: string): FileChange {
  return { status: "M", path: file, blob: "b" }
}

test("a complete demand has the three sections with content, in any heading case", () => {
  assert.deepEqual(demandSectionProblems(complete), [])
  assert.deepEqual(demandSectionProblems(complete.replace("## What changes", "## what CHANGES")), [])
})

test("a missing or empty section is named", () => {
  assert.deepEqual(demandSectionProblems("## Why\nreason\n## What changes\n\n## Other\nx", "t/CAPABILITIES_DEMANDS.md"), [
    "t/CAPABILITIES_DEMANDS.md: the \"## What changes\" section is missing or empty",
    "t/CAPABILITIES_DEMANDS.md: the \"## Secrets\" section is missing or empty",
  ])
})

test("only a change under packages/capabilities/ needs a demand, and it must sit in the ticket folder", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-demands-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(path.join(root, "ticket"))
  assert.deepEqual(capabilityDemandProblems([change("packages/core/src/a.ts")], ["ticket"], root), [])
  assert.deepEqual(capabilityDemandProblems([change("packages/capabilities/auth/src/a/main.ts")], ["ticket"], root), [
    "This change touches packages/capabilities/: add CAPABILITIES_DEMANDS.md to the ticket folder with \"## Why\", \"## What changes\", \"## Secrets\"",
  ])
  writeFileSync(path.join(root, "ticket", "CAPABILITIES_DEMANDS.md"), complete)
  assert.deepEqual(capabilityDemandProblems([change("packages/capabilities/auth/src/a/main.ts")], ["ticket"], root), [])
})

test("capabilityDemandProblems reports empty sections when the demands file exists", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-demands-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(path.join(root, "ticket"))
  writeFileSync(path.join(root, "ticket", "CAPABILITIES_DEMANDS.md"), "## Why\n\n## What changes\n\n## Secrets\n")
  assert.deepEqual(capabilityDemandProblems([change("packages/capabilities/auth/src/a/main.ts")], ["ticket"], root), [
    "ticket/CAPABILITIES_DEMANDS.md: the \"## Why\" section is missing or empty",
    "ticket/CAPABILITIES_DEMANDS.md: the \"## What changes\" section is missing or empty",
    "ticket/CAPABILITIES_DEMANDS.md: the \"## Secrets\" section is missing or empty",
  ])
})

test("multiple ticket demand files are all checked", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-demands-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(path.join(root, "one"))
  mkdirSync(path.join(root, "two"))
  writeFileSync(path.join(root, "one", "CAPABILITIES_DEMANDS.md"), complete)
  writeFileSync(path.join(root, "two", "CAPABILITIES_DEMANDS.md"), "## Why\nonly why\n")
  assert.deepEqual(capabilityDemandProblems([change("packages/capabilities/auth/src/a/main.ts")], ["one", "two"], root), [
    "two/CAPABILITIES_DEMANDS.md: the \"## What changes\" section is missing or empty",
    "two/CAPABILITIES_DEMANDS.md: the \"## Secrets\" section is missing or empty",
  ])
})
