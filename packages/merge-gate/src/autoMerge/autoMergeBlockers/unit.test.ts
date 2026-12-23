import assert from "node:assert/strict"
import { test } from "node:test"
import type { FileChange } from "../../changes/index.ts"
import { autoMergeBlockers } from "./main.ts"
import type { MergePolicy } from "./typing.ts"

const policy: MergePolicy = {
  protectedPaths: ["sdlc/**", ".lumpcode/**"],
  protectedChanges: ["packages/**/ruleset.json"],
}

const lump = ".lumpcode/lumps/features"
const items = `${lump}/backlogItems`

function blockers(changes: FileChange[]) {
  return autoMergeBlockers({ changes }, policy)
}

function change(status: FileChange["status"], file: string, blob: string | null = "b1"): FileChange {
  return { status, path: file, blob: status === "D" ? null : blob }
}

test("product changes merge and frame changes are blocked", () => {
  assert.deepEqual(blockers([change("M", "packages/core/src/index.ts"), change("M", "sdlc/src/index.ts")]), [
    { path: "sdlc/src/index.ts", reason: "protected-path" },
  ])
})

test("backlog items merge, including an edited contract", () => {
  assert.deepEqual(blockers([
    change("A", `${items}/todo/new/desc.yml`),
    change("M", `${items}/todo/t/expect.yml`),
    change("M", `${items}/todo/t/expect-tests.yml`),
    change("D", `${items}/completed/old/requirements.md`),
    change("A", `${items}/completed/t/mutation-proof.json`),
    change("A", `${items}/completed/t/learnings.md`),
  ]), [])
})

test("a lump folder root blocks every file except markdown and text", () => {
  assert.deepEqual(blockers([
    change("M", `${lump}/config.ts`),
    change("A", `${lump}/extra.json`),
    change("A", `${lump}/notes.yml`),
    change("M", `${lump}/founding-decision-round-requirements.md`),
    change("A", `${lump}/notes.txt`),
    change("M", ".lumpcode/lumps/_shared/bloupFeatureBacklog.ts"),
    change("M", ".lumpcode/project.json"),
    change("M", ".lumpcode/daemons/main.json"),
    change("A", `${lump}/internal/helper.ts`),
  ]), [
    { path: `${lump}/config.ts`, reason: "protected-path" },
    { path: `${lump}/extra.json`, reason: "protected-path" },
    { path: `${lump}/notes.yml`, reason: "protected-path" },
    { path: ".lumpcode/lumps/_shared/bloupFeatureBacklog.ts", reason: "protected-path" },
    { path: ".lumpcode/project.json", reason: "protected-path" },
    { path: ".lumpcode/daemons/main.json", reason: "protected-path" },
    { path: `${lump}/internal/helper.ts`, reason: "protected-path" },
  ])
})

test("an artifact name outside lumpcode prose is still protected", () => {
  assert.deepEqual(blockers([change("A", "sdlc/mutation-proof.json"), change("A", "sdlc/learnings.md")]), [
    { path: "sdlc/mutation-proof.json", reason: "protected-path" },
    { path: "sdlc/learnings.md", reason: "protected-path" },
  ])
})

test("a blow-up marker blocks anywhere and is named as a blow-up", () => {
  assert.deepEqual(blockers([change("A", `${items}/completed/t/blow-up.json`), change("A", "packages/x/blow-up.json")]), [
    { path: `${items}/completed/t/blow-up.json`, reason: "blow-up" },
    { path: "packages/x/blow-up.json", reason: "blow-up" },
  ])
})

test("a new ruleset can merge but changing or deleting one is blocked", () => {
  assert.deepEqual(blockers([
    change("A", "packages/libs/store/ruleset.json"),
    change("M", "packages/core/ruleset.json"),
    change("D", "packages/apps/web/ruleset.json"),
  ]), [
    { path: "packages/core/ruleset.json", reason: "protected-change" },
    { path: "packages/apps/web/ruleset.json", reason: "protected-change" },
  ])
})
