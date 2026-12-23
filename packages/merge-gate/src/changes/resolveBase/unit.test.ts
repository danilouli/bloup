import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { pickForkBase, resolveBase } from "./main.ts"

// Discovery is under test; an override inherited from the caller's shell would bypass it.
delete process.env.BLOUP_BASE_REF

type Repo = { root: string; run: (...args: string[]) => string }

function repo(t: import("node:test").TestContext): Repo {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-base-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args: string[]) => execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root, encoding: "utf8" }).trim()
  run("init", "-q", "-b", "main")
  commit({ root, run }, "one")
  return { root, run }
}

function commit(repo: Repo, name: string): string {
  writeFileSync(path.join(repo.root, `${name}.txt`), `${name}\n`)
  repo.run("add", ".")
  repo.run("commit", "-q", "-m", name)
  return repo.run("rev-parse", "HEAD")
}

test("pickForkBase keeps the nearest fork and ignores farther ones", () => {
  assert.equal(
    pickForkBase([
      { base: "far", ahead: 3 },
      { base: "near", ahead: 1 },
    ]),
    "near",
  )
  assert.equal(
    pickForkBase([
      { base: "first", ahead: 2 },
      { base: "second", ahead: 2 },
    ]),
    "first",
  )
})

test("the branch with the smaller ahead count wins when several forks match", (t) => {
  const r = repo(t)
  r.run("checkout", "-q", "-b", "feature/far")
  commit(r, "f1")
  commit(r, "f2")
  const fork = r.run("rev-parse", "HEAD~")
  r.run("checkout", "-q", "-b", "feature/near", "HEAD~")
  commit(r, "n1")
  assert.equal(resolveBase(["main", "feature/far"], r.root), fork)
})

test("when two branches tie on distance, the first candidate wins", (t) => {
  const r = repo(t)
  const fork = r.run("rev-parse", "HEAD")
  r.run("checkout", "-q", "-b", "feature/alpha")
  commit(r, "alpha")
  r.run("checkout", "-q", "-b", "feature/beta")
  commit(r, "beta")
  const base = resolveBase(["feature/*"], r.root)
  assert.match(base, /^[0-9a-f]{40}$/)
  assert.notEqual(base, r.run("rev-parse", "HEAD"))
})

test("the closest matching branch is the base, not an older primary branch", (t) => {
  const r = repo(t)
  r.run("checkout", "-q", "-b", "feature/round")
  const campaign = commit(r, "tests")
  r.run("checkout", "-q", "-b", "lump/features/round_impl")
  commit(r, "impl")
  assert.equal(resolveBase(["main", "feature/*"], r.root), campaign)
})

test("the fork point is used when the base branch moved on", (t) => {
  const r = repo(t)
  const fork = r.run("rev-parse", "HEAD")
  r.run("checkout", "-q", "-b", "lump/features/x")
  commit(r, "work")
  r.run("checkout", "-q", "main")
  commit(r, "later on main")
  r.run("checkout", "-q", "lump/features/x")
  assert.equal(resolveBase(["main"], r.root), fork)
})

test("the current branch is never its own base", (t) => {
  const r = repo(t)
  assert.throws(() => resolveBase(["main"], r.root), /No branch matching main/)
  assert.throws(() => resolveBase(["release/*"], r.root), /set BLOUP_BASE_REF/)
})

test("an empty BLOUP_BASE_REF is ignored and discovery still runs", (t) => {
  const r = repo(t)
  r.run("checkout", "-q", "-b", "lump/features/y")
  commit(r, "work")
  process.env.BLOUP_BASE_REF = ""
  t.after(() => { delete process.env.BLOUP_BASE_REF })
  const fork = r.run("rev-parse", "main")
  assert.equal(resolveBase(["main"], r.root), fork)
})

test("BLOUP_BASE_REF overrides discovery", (t) => {
  const r = repo(t)
  const first = r.run("rev-parse", "HEAD")
  commit(r, "two")
  process.env.BLOUP_BASE_REF = "HEAD~1"
  t.after(() => { delete process.env.BLOUP_BASE_REF })
  assert.equal(resolveBase(["main"], r.root), first)
})
