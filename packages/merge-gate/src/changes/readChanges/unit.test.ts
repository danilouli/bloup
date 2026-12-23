import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { blobOrNull, blobs, contentChanged, nextChange, parseRawDiff, readChanges, status } from "./main.ts"

const blobA = "a".repeat(40)
const zero = "0".repeat(40)

test("blobs splits git meta fields even when segments are missing", () => {
  assert.deepEqual(blobs(`:100644 100644 ${blobA}`), {
    fromBlob: blobA,
    blob: "",
    letter: "M",
  })
})

test("blobOrNull treats empty hash fields as absent", () => {
  assert.equal(blobOrNull("0".repeat(40)), null)
  assert.equal(blobOrNull("a".repeat(40)), "a".repeat(40))
  assert.equal(blobOrNull(""), "")
})

test("status maps git letters onto the reduced change status set", () => {
  assert.equal(status("A"), "A")
  assert.equal(status("D"), "D")
  assert.equal(status("R100"), "R")
  assert.equal(status("M"), "M")
  assert.equal(status("X"), "M")
})

test("a pure rename keeps its content while an add, edit, or content-changing rename does not", () => {
  assert.equal(contentChanged({ status: "A", path: "new.ts", blob: blobA }), true)
  assert.equal(contentChanged({ status: "M", path: "old.ts", blob: blobA }), true)
  assert.equal(contentChanged({ status: "R", path: "new.ts", from: "old.ts", blob: blobA, fromBlob: blobA }), false)
  assert.equal(contentChanged({ status: "R", path: "new.ts", from: "old.ts", blob: "c".repeat(40), fromBlob: blobA }), true)
})

test("raw diff records keep status, path, and the new blob", () => {
  const raw = [
    `:100644 100644 ${blobA} ${"b".repeat(40)} M`, "src/main.ts",
    `:000000 100644 ${zero} ${blobA} A`, "src/new file.ts",
    `:100644 000000 ${blobA} ${zero} D`, "src/gone.ts",
    `:100644 100755 ${blobA} ${blobA} T`, "bin/run",
    "",
  ].join("\0")
  assert.deepEqual(parseRawDiff(raw), [
    { status: "M", path: "src/main.ts", blob: "b".repeat(40) },
    { status: "A", path: "src/new file.ts", blob: blobA },
    { status: "D", path: "src/gone.ts", blob: null },
    { status: "M", path: "bin/run", blob: blobA },
  ])
  assert.deepEqual(parseRawDiff(""), [])
})

function repo(t: import("node:test").TestContext): string {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-changes-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args: string[]) => execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root })
  run("init", "-q", "-b", "main")
  writeFileSync(path.join(root, "kept.ts"), "kept\n")
  writeFileSync(path.join(root, "gone.ts"), "gone\n")
  run("add", ".")
  run("commit", "-q", "-m", "base")
  return root
}

test("worktree changes include committed, modified, deleted, and untracked files", (t) => {
  const root = repo(t)
  const run = (...args: string[]) => execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root })
  const base = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim()
  writeFileSync(path.join(root, "committed.ts"), "committed\n")
  run("add", "committed.ts")
  run("commit", "-q", "-m", "agent commit")
  writeFileSync(path.join(root, "kept.ts"), "changed\n")
  rmSync(path.join(root, "gone.ts"))
  writeFileSync(path.join(root, "fresh.ts"), "fresh\n")
  const changes = readChanges(base, undefined, root)
  const byPath = new Map(changes.map((change) => [change.path, change]))
  assert.deepEqual([...byPath.keys()].sort(), ["committed.ts", "fresh.ts", "gone.ts", "kept.ts"])
  assert.equal(byPath.get("committed.ts")?.status, "A")
  assert.equal(byPath.get("kept.ts")?.status, "M")
  assert.equal(byPath.get("gone.ts")?.status, "D")
  assert.equal(byPath.get("gone.ts")?.blob, null)
  const freshBlob = execFileSync("git", ["hash-object", "fresh.ts"], { cwd: root, encoding: "utf8" }).trim()
  assert.equal(byPath.get("fresh.ts")?.blob, freshBlob)
})

test("a head ref compares two commits and ignores the worktree", (t) => {
  const root = repo(t)
  const run = (...args: string[]) => execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root })
  writeFileSync(path.join(root, "kept.ts"), "head\n")
  run("commit", "-q", "-am", "head")
  writeFileSync(path.join(root, "untracked.ts"), "ignored\n")
  const [kept] = readChanges("HEAD~1", "HEAD", root)
  assert.equal(kept?.path, "kept.ts")
  assert.equal(kept?.blob, execFileSync("git", ["rev-parse", "HEAD:kept.ts"], { cwd: root, encoding: "utf8" }).trim())
  assert.equal(readChanges("HEAD~1", "HEAD", root).length, 1)
})

test("a git failure is reported instead of an empty change set", (t) => {
  const root = repo(t)
  assert.throws(() => readChanges("no-such-ref", undefined, root), /git diff .* failed/)
})

test("raw diff records renames with the old path and similarity score", () => {
  const raw = [
    `:100644 100644 ${blobA} ${"c".repeat(40)} R085`, "src/old.ts", "src/new.ts",
    `:100644 100644 ${blobA} ${blobA} R100`, "kept/name.ts", "moved/name.ts",
    "",
  ].join("\0")
  assert.deepEqual(parseRawDiff(raw), [
    { status: "R", path: "src/new.ts", from: "src/old.ts", similarity: 85, blob: "c".repeat(40), fromBlob: blobA },
    { status: "R", path: "moved/name.ts", from: "kept/name.ts", similarity: 100, blob: blobA, fromBlob: blobA },
  ])
})

test("readChanges reports rename pairs between commits", (t) => {
  const root = repo(t)
  const run = (...args: string[]) => execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root })
  run("mv", "kept.ts", "moved.ts")
  writeFileSync(path.join(root, "moved.ts"), "kept\n")
  run("commit", "-q", "-am", "rename")
  const changes = readChanges("HEAD~1", "HEAD", root)
  assert.equal(changes.length, 1)
  assert.equal(changes[0]?.status, "R")
  assert.equal(changes[0]?.from, "kept.ts")
  assert.equal(changes[0]?.path, "moved.ts")
  assert.equal(changes[0]?.similarity, 100)
  assert.equal(changes[0]?.blob, execFileSync("git", ["rev-parse", "HEAD:moved.ts"], { cwd: root, encoding: "utf8" }).trim())
})

test("a meta line without a status letter is recorded as modified", () => {
  const raw = [`:100644 100644 ${blobA} ${blobA}`, "only-path.ts", ""].join("\0")
  assert.deepEqual(parseRawDiff(raw), [
    { status: "M", path: "only-path.ts", blob: blobA },
  ])
})

test("parseRawDiff accepts fields with missing hash segments", () => {
  const raw = [`:100644`, "orphan.ts", ""].join("\0")
  assert.deepEqual(parseRawDiff(raw), [
    { status: "M", path: "orphan.ts", blob: "" },
  ])
})

test("parseRawDiff stops cleanly when only a meta line is present", () => {
  const raw = [`:100644 100644 ${blobA} ${blobA} M`, ""].join("\0")
  assert.deepEqual(parseRawDiff(raw), [
    { status: "M", path: "", blob: blobA },
  ])
  assert.deepEqual(parseRawDiff(`:100644 100644 ${blobA} ${blobA} X`), [
    { status: "M", path: "", blob: blobA },
  ])
  assert.deepEqual(parseRawDiff(`:100644 100644 ${blobA} ${blobA} M`), [
    { status: "M", path: "", blob: blobA },
  ])
})

test("a truncated rename record keeps empty paths and a null blob", () => {
  const raw = [`:100644 100644 ${blobA} ${zero} R100`, "", ""].join("\0")
  assert.deepEqual(parseRawDiff(raw), [
    { status: "R", path: "", from: "", similarity: 100, blob: null, fromBlob: blobA },
  ])
})

test("zero blobs stay null on an add", () => {
  const raw = [`:100644 100644 ${zero} ${zero} A`, "fresh.ts", ""].join("\0")
  assert.deepEqual(parseRawDiff(raw), [
    { status: "A", path: "fresh.ts", blob: null },
  ])
})

test("nextChange tolerates a missing meta slot at the index", () => {
  const fields: string[] = ["meta", "path"]
  delete fields[0]
  assert.deepEqual(nextChange(fields, 0).change, { status: "M", path: "path", blob: "" })
})
