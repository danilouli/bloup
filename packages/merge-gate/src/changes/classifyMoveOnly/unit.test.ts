import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { readChanges } from "../readChanges/index.ts"
import type { FileChange } from "../readChanges/index.ts"
import {
  atomRelative,
  changeContentMatches,
  classifyMoveOnly,
  domainRelative,
  enclosingAtom,
  equivalentMoveContent,
  relatedAreMoveOnly,
  renameFitsScope,
  underPlace,
} from "./main.ts"

const blob = "b".repeat(40)

function rename(from: string, to: string, similarity = 100): FileChange {
  return { status: "R", path: to, from, similarity, blob } as FileChange
}

function modified(file: string): FileChange {
  return { status: "M", path: file, blob }
}

function contents(before: Record<string, string>, after: Record<string, string>) {
  return {
    before: (path: string) => before[path] ?? "",
    after: (path: string) => after[path] ?? "",
  }
}

const atomMain = "pkg/src/domains/demo/atom/main.ts"
const atomTest = "pkg/src/domains/demo/atom/unit.test.ts"
const atomTyping = "pkg/src/domains/demo/atom/typing.ts"
const movedMain = "pkg/src/domains/demo/moved/main.ts"
const movedTest = "pkg/src/domains/demo/moved/unit.test.ts"
const movedTyping = "pkg/src/domains/demo/moved/typing.ts"

const identicalBody = "export function add(a: number, b: number): number {\n  return a + b\n}\n"
const identicalTest = [
  "import assert from \"node:assert/strict\"",
  "import { test } from \"node:test\"",
  "import { add } from \"./main.ts\"",
  "test(\"adds\", () => assert.equal(add(1, 2), 3))",
  "",
].join("\n")

test("an identical rename of every atom file is move-only", () => {
  const changes = [
    rename(atomMain, movedMain),
    rename(atomTest, movedTest),
    rename(atomTyping, movedTyping),
  ]
  const classification = classifyMoveOnly(changes, {
    contents: contents(
      {
        [atomMain]: identicalBody,
        [atomTest]: identicalTest,
        [atomTyping]: "export type N = number\n",
      },
      {
        [movedMain]: identicalBody,
        [movedTest]: identicalTest,
        [movedTyping]: "export type N = number\n",
      },
    ),
  })
  assert.deepEqual(classification.atoms, [
    { from: "pkg/src/domains/demo/atom", to: "pkg/src/domains/demo/moved" },
  ])
  assert.deepEqual(classification.domains, [])
  assert.deepEqual(
    classification.atoms.map(({ from, to }) => `move-only: ${from} -> ${to}`),
    ["move-only: pkg/src/domains/demo/atom -> pkg/src/domains/demo/moved"],
  )
})

test("an import or export-from specifier change alone stays move-only", () => {
  const beforeMain = "import { helper } from \"../oldHelper.ts\"\nexport const value = helper()\n"
  const afterMain = "import { helper } from \"../../shared/helper.ts\"\nexport const value = helper()\n"
  const beforeBarrel = "export { value } from \"./legacy.ts\"\n"
  const afterBarrel = "export { value } from \"./main.ts\"\n"
  const beforeIndex = "pkg/src/domains/demo/atom/index.ts"
  const afterIndex = "pkg/src/domains/demo/moved/index.ts"
  const changes = [
    rename(atomMain, movedMain),
    rename(atomTest, movedTest),
    rename(beforeIndex, afterIndex),
  ]
  const classification = classifyMoveOnly(changes, {
    contents: contents(
      {
        [atomMain]: beforeMain,
        [atomTest]: identicalTest,
        [beforeIndex]: beforeBarrel,
      },
      {
        [movedMain]: afterMain,
        [movedTest]: identicalTest,
        [afterIndex]: afterBarrel,
      },
    ),
  })
  assert.deepEqual(classification.atoms, [
    { from: "pkg/src/domains/demo/atom", to: "pkg/src/domains/demo/moved" },
  ])
})

test("a logic change on a renamed atom file is not move-only", () => {
  const beforeMain = "export function add(a: number, b: number): number {\n  return a + b\n}\n"
  const afterMain = "export function add(a: number, b: number): number {\n  return a - b\n}\n"
  const changes = [rename(atomMain, movedMain), rename(atomTest, movedTest)]
  const classification = classifyMoveOnly(changes, {
    contents: contents(
      { [atomMain]: beforeMain, [atomTest]: identicalTest },
      { [movedMain]: afterMain, [movedTest]: identicalTest },
    ),
  })
  assert.deepEqual(classification.atoms, [])
  assert.deepEqual(classification.domains, [])
})

test("a partial move that leaves an atom file unrenamed is not move-only", () => {
  const changes = [
    rename(atomMain, movedMain),
    rename(atomTest, movedTest),
    modified(atomTyping),
  ]
  const classification = classifyMoveOnly(changes, {
    contents: contents(
      {
        [atomMain]: identicalBody,
        [atomTest]: identicalTest,
        [atomTyping]: "export type N = number\n",
      },
      {
        [movedMain]: identicalBody,
        [movedTest]: identicalTest,
        [atomTyping]: "export type N = string\n",
      },
    ),
  })
  assert.deepEqual(classification.atoms, [])
})

test("a renamed unit test whose assertion changed is not move-only", () => {
  const afterTest = identicalTest.replace("add(1, 2), 3)", "add(1, 2), 4)")
  const changes = [rename(atomMain, movedMain), rename(atomTest, movedTest)]
  const classification = classifyMoveOnly(changes, {
    contents: contents(
      { [atomMain]: identicalBody, [atomTest]: identicalTest },
      { [movedMain]: identicalBody, [movedTest]: afterTest },
    ),
  })
  assert.deepEqual(classification.atoms, [])
})

test("a domain is move-only when its int tests and every changed atom are move-only", () => {
  const oldInt = "pkg/src/domains/demo/int.test.ts"
  const newInt = "pkg/src/domains/relocated/int.test.ts"
  const oldCase = "pkg/src/domains/demo/int.test/case.ts"
  const newCase = "pkg/src/domains/relocated/int.test/case.ts"
  const intBefore = "import \"./atom/main.ts\"\n"
  const intAfter = "import \"./moved/main.ts\"\n"
  const caseBody = "export const ready = true\n"
  const changes = [
    rename(atomMain, movedMain),
    rename(atomTest, movedTest),
    rename(oldInt, newInt),
    rename(oldCase, newCase),
  ]
  const classification = classifyMoveOnly(changes, {
    contents: contents(
      {
        [atomMain]: identicalBody,
        [atomTest]: identicalTest,
        [oldInt]: intBefore,
        [oldCase]: caseBody,
      },
      {
        [movedMain]: identicalBody,
        [movedTest]: identicalTest,
        [newInt]: intAfter,
        [newCase]: caseBody,
      },
    ),
  })
  assert.deepEqual(classification.atoms, [
    { from: "pkg/src/domains/demo/atom", to: "pkg/src/domains/demo/moved" },
  ])
  assert.deepEqual(classification.domains, [
    { from: "pkg/src/domains/demo", to: "pkg/src/domains/relocated" },
  ])
  assert.deepEqual(
    classification.domains.map(({ from, to }) => `move-only: ${from} -> ${to}`),
    ["move-only: pkg/src/domains/demo -> pkg/src/domains/relocated"],
  )
})

test("a domain whose int test assertion changed is not move-only", () => {
  const oldInt = "pkg/src/domains/demo/int.test.ts"
  const newInt = "pkg/src/domains/relocated/int.test.ts"
  const changes = [
    rename(atomMain, movedMain),
    rename(atomTest, movedTest),
    rename(oldInt, newInt),
  ]
  const classification = classifyMoveOnly(changes, {
    contents: contents(
      {
        [atomMain]: identicalBody,
        [atomTest]: identicalTest,
        [oldInt]: "import assert from \"node:assert/strict\"\nassert.equal(1, 1)\n",
      },
      {
        [movedMain]: identicalBody,
        [movedTest]: identicalTest,
        [newInt]: "import assert from \"node:assert/strict\"\nassert.equal(1, 2)\n",
      },
    ),
  })
  assert.deepEqual(classification.atoms, [
    { from: "pkg/src/domains/demo/atom", to: "pkg/src/domains/demo/moved" },
  ])
  assert.deepEqual(classification.domains, [])
})

test("changeContentMatches ignores changes without a from path", () => {
  assert.equal(changeContentMatches({ status: "M", path: atomMain, blob }, {
    before: () => identicalBody,
    after: () => identicalBody,
  }), false)
})

test("renameFitsScope rejects renames whose relative paths do not line up", () => {
  const scope = {
    from: "pkg/src/domains/demo/atom",
    to: "pkg/src/domains/demo/moved",
    locate: enclosingAtom,
    relative: atomRelative,
  }
  assert.equal(renameFitsScope(rename(atomMain, movedTest), scope), false)
  assert.equal(renameFitsScope(rename(atomMain, "pkg/src/domains/other/atom/main.ts"), scope), false)
})

test("relatedAreMoveOnly rejects empty related change sets", () => {
  assert.equal(relatedAreMoveOnly([], {
    from: "pkg/src/domains/demo/atom",
    to: "pkg/src/domains/demo/moved",
    locate: enclosingAtom,
    relative: atomRelative,
  }, contents({ [atomMain]: identicalBody }, { [movedMain]: identicalBody })), false)
})

test("underPlace treats exact and nested paths as in scope", () => {
  assert.equal(underPlace("pkg/src/domains/demo/atom", "pkg/src/domains/demo"), true)
  assert.equal(underPlace("pkg/src/domains/demo", "pkg/src/domains/demo"), true)
  assert.equal(underPlace("pkg/src/domains/other/atom", "pkg/src/domains/demo"), false)
})

test("atomRelative and domainRelative only answer inside their scope", () => {
  assert.equal(atomRelative(atomMain, "pkg/src/domains/demo/atom"), "main.ts")
  assert.equal(atomRelative("pkg/other/main.ts", "pkg/src/domains/demo/atom"), null)
  assert.equal(domainRelative("pkg/src/domains/demo/int.test/case.ts", "pkg/src/domains/demo"), "int.test/case.ts")
  assert.equal(domainRelative("pkg/src/domains/demo/int.test/case.ts", "pkg/src/domains/other"), null)
})

test("classifyMoveOnly requires injected contents or a git root", () => {
  assert.throws(() => classifyMoveOnly([], {}), /requires contents or root/)
})

test("equivalentMoveContent treats identical text as equivalent", () => {
  assert.equal(equivalentMoveContent("same\n", "same\n"), true)
})

test("rename records without a from path never classify", () => {
  assert.deepEqual(classifyMoveOnly([
    { status: "R", path: movedMain, similarity: 100, blob },
  ] as FileChange[], {
    contents: contents({ [atomMain]: identicalBody }, { [movedMain]: identicalBody }),
  }).atoms, [])
})

test("domain-relative lookup rejects paths outside the renamed domain", () => {
  const oldCase = "pkg/src/domains/demo/int.test/case.ts"
  assert.deepEqual(classifyMoveOnly([
    rename(oldCase, "pkg/src/domains/demo/other/case.ts"),
  ], {
    contents: contents(
      { [oldCase]: "export const ready = true\n" },
      { ["pkg/src/domains/demo/other/case.ts"]: "export const ready = true\n" },
    ),
  }).domains, [])
})

test("before-text from the git root is empty when a rename blob is absent", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-classify-fromblob-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args: string[]) =>
    execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root, encoding: "utf8" })
  run("init", "-q", "-b", "main")
  mkdirSync(path.dirname(path.join(root, atomMain)), { recursive: true })
  writeFileSync(path.join(root, atomMain), identicalBody)
  writeFileSync(path.join(root, atomTest), identicalTest)
  run("add", ".")
  run("commit", "-q", "-m", "base")
  const base = run("rev-parse", "HEAD").trim()
  mkdirSync(path.dirname(path.join(root, movedMain)), { recursive: true })
  renameSync(path.join(root, atomMain), path.join(root, movedMain))
  renameSync(path.join(root, atomTest), path.join(root, movedTest))
  run("add", "-A")
  run("commit", "-q", "-m", "move")
  const changes = readChanges(base, "HEAD", root).map((change) => ({ ...change, fromBlob: null }))
  assert.doesNotThrow(() => classifyMoveOnly(changes, { root }))
})

test("a rename from an atom onto itself is ignored", () => {
  assert.deepEqual(classifyMoveOnly([rename(atomMain, atomMain)], {
    contents: contents({ [atomMain]: identicalBody }, { [atomMain]: identicalBody }),
  }).atoms, [])
})

test("side-effect-only import lines ignore specifiers when normalizing moves", () => {
  assert.equal(equivalentMoveContent("import \"./old.ts\"\n", "import \"./new.ts\"\n"), true)
})

test("equivalentMoveContent allows specifier-only import changes and refuses other edits", () => {
  assert.equal(
    equivalentMoveContent(
      "import { helper } from \"../old.ts\"\nexport const value = helper()\n",
      "import { helper } from \"../../shared/helper.ts\"\nexport const value = helper()\n",
    ),
    true,
  )
  assert.equal(
    equivalentMoveContent("import \"./legacy.ts\"\n", "import \"./main.ts\"\n"),
    true,
  )
  assert.equal(
    equivalentMoveContent(
      "import { x } from \"./a\"",
      "import { x } from \"./a\"; // trailing comment",
    ),
    false,
  )
  assert.equal(
    equivalentMoveContent("import \"./a\"", "import \"./a\"; // note"),
    false,
  )
  assert.equal(equivalentMoveContent("export const n = 1\n", "export const n = 2\n"), false)
})

test("a single renamed atom file with identical content is move-only", () => {
  const classification = classifyMoveOnly([rename(atomMain, movedMain)], {
    contents: contents({ [atomMain]: identicalBody }, { [movedMain]: identicalBody }),
  })
  assert.deepEqual(classification.atoms, [
    { from: "pkg/src/domains/demo/atom", to: "pkg/src/domains/demo/moved" },
  ])
})

test("renaming atom files onto mismatched relative paths is not move-only", () => {
  const classification = classifyMoveOnly([
    rename(atomMain, movedTest),
    rename(atomTest, movedMain),
  ], {
    contents: contents(
      { [atomMain]: identicalBody, [atomTest]: identicalTest },
      { [movedTest]: identicalBody, [movedMain]: identicalTest },
    ),
  })
  assert.deepEqual(classification.atoms, [])
})

test("an internal helper rename with identical content stays move-only", () => {
  const fromInternal = "pkg/src/domains/demo/atom/internal/helper.ts"
  const toInternal = "pkg/src/domains/demo/moved/internal/helper.ts"
  const body = "export const tip = 1\n"
  const classification = classifyMoveOnly([
    rename(atomMain, movedMain),
    rename(atomTest, movedTest),
    rename(fromInternal, toInternal),
  ], {
    contents: contents(
      { [atomMain]: identicalBody, [atomTest]: identicalTest, [fromInternal]: body },
      { [movedMain]: identicalBody, [movedTest]: identicalTest, [toInternal]: body },
    ),
  })
  assert.deepEqual(classification.atoms, [
    { from: "pkg/src/domains/demo/atom", to: "pkg/src/domains/demo/moved" },
  ])
})

test("a domain with a non-move-only atom is not move-only", () => {
  const oldInt = "pkg/src/domains/demo/int.test.ts"
  const newInt = "pkg/src/domains/relocated/int.test.ts"
  const beforeMain = "export function add(a: number, b: number): number {\n  return a + b\n}\n"
  const afterMain = "export function add(a: number, b: number): number {\n  return a - b\n}\n"
  const classification = classifyMoveOnly([
    rename(atomMain, movedMain),
    rename(atomTest, movedTest),
    rename(oldInt, newInt),
  ], {
    contents: contents(
      {
        [atomMain]: beforeMain,
        [atomTest]: identicalTest,
        [oldInt]: "import \"./atom/main.ts\"\n",
      },
      {
        [movedMain]: afterMain,
        [movedTest]: identicalTest,
        [newInt]: "import \"./moved/main.ts\"\n",
      },
    ),
  })
  assert.deepEqual(classification.atoms, [])
  assert.deepEqual(classification.domains, [])
})

test("a domain whose int.test case assertion changed is not move-only", () => {
  const oldInt = "pkg/src/domains/demo/int.test.ts"
  const newInt = "pkg/src/domains/relocated/int.test.ts"
  const oldCase = "pkg/src/domains/demo/int.test/case.ts"
  const newCase = "pkg/src/domains/relocated/int.test/case.ts"
  const classification = classifyMoveOnly([
    rename(atomMain, movedMain),
    rename(atomTest, movedTest),
    rename(oldInt, newInt),
    rename(oldCase, newCase),
  ], {
    contents: contents(
      {
        [atomMain]: identicalBody,
        [atomTest]: identicalTest,
        [oldInt]: "import \"./atom/main.ts\"\n",
        [oldCase]: "export const ready = true\n",
      },
      {
        [movedMain]: identicalBody,
        [movedTest]: identicalTest,
        [newInt]: "import \"./moved/main.ts\"\n",
        [newCase]: "export const ready = false\n",
      },
    ),
  })
  assert.deepEqual(classification.atoms, [
    { from: "pkg/src/domains/demo/atom", to: "pkg/src/domains/demo/moved" },
  ])
  assert.deepEqual(classification.domains, [])
})

test("a domain int test renamed onto a different relative path is not move-only", () => {
  const oldInt = "pkg/src/domains/demo/int.test.ts"
  const newCase = "pkg/src/domains/relocated/int.test/case.ts"
  const classification = classifyMoveOnly([
    rename(atomMain, movedMain),
    rename(atomTest, movedTest),
    rename(oldInt, newCase),
  ], {
    contents: contents(
      {
        [atomMain]: identicalBody,
        [atomTest]: identicalTest,
        [oldInt]: "import \"./atom/main.ts\"\n",
      },
      {
        [movedMain]: identicalBody,
        [movedTest]: identicalTest,
        [newCase]: "import \"./moved/main.ts\"\n",
      },
    ),
  })
  assert.deepEqual(classification.domains, [])
})

test("classifyMoveOnly with a git root reads rename blobs for identical moves", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-classify-root-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args: string[]) =>
    execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root, encoding: "utf8" })
  run("init", "-q", "-b", "main")
  const write = (file: string, text: string) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), text)
  }
  write("pkg/src/domains/demo/kept/main.ts", identicalBody)
  write("pkg/src/domains/demo/kept/unit.test.ts", identicalTest)
  run("add", ".")
  run("commit", "-q", "-m", "base")
  const base = run("rev-parse", "HEAD").trim()
  mkdirSync(path.join(root, "pkg/src/domains/demo/moved"), { recursive: true })
  renameSync(path.join(root, "pkg/src/domains/demo/kept/main.ts"), path.join(root, "pkg/src/domains/demo/moved/main.ts"))
  renameSync(path.join(root, "pkg/src/domains/demo/kept/unit.test.ts"), path.join(root, "pkg/src/domains/demo/moved/unit.test.ts"))
  rmSync(path.join(root, "pkg/src/domains/demo/kept"), { recursive: true, force: true })
  run("add", "-A")
  run("commit", "-q", "-m", "move")
  const changes = readChanges(base, "HEAD", root)
  assert.deepEqual(classifyMoveOnly(changes, { root }).atoms, [
    { from: "pkg/src/domains/demo/kept", to: "pkg/src/domains/demo/moved" },
  ])
})

test("enclosingAtom ignores a leading internal segment and a trailing internal file name", () => {
  assert.equal(enclosingAtom("internal/helper.ts"), null)
  assert.equal(enclosingAtom("pkg/src/domains/demo/atom/internal"), null)
  assert.equal(enclosingAtom("pkg/src/domains/demo/atom/internal/helper.ts"), "pkg/src/domains/demo/atom")
})

test("change.from is required when judging uncovered atoms under a domain", () => {
  const oldInt = "pkg/src/domains/demo/int.test.ts"
  const newInt = "pkg/src/domains/relocated/int.test.ts"
  const beforeMain = "export function add(a: number, b: number): number {\n  return a + b\n}\n"
  const afterMain = "export function add(a: number, b: number): number {\n  return a - b\n}\n"
  const elsewhere = "pkg/src/domains/other/atom/main.ts"
  const elsewhereTest = "pkg/src/domains/other/atom/unit.test.ts"
  const classification = classifyMoveOnly([
    rename(atomMain, elsewhere),
    rename(atomTest, elsewhereTest),
    rename(oldInt, newInt),
  ], {
    contents: contents(
      {
        [atomMain]: beforeMain,
        [atomTest]: identicalTest,
        [oldInt]: "import \"./atom/main.ts\"\n",
      },
      {
        [elsewhere]: afterMain,
        [elsewhereTest]: identicalTest,
        [newInt]: "import \"../other/atom/main.ts\"\n",
      },
    ),
  })
  assert.deepEqual(classification.domains, [])
})

test("a domain move ignores move-only atoms outside the renamed domain root", () => {
  const otherMain = "pkg/src/domains/other/atom/main.ts"
  const otherMoved = "pkg/src/domains/other/moved/main.ts"
  const otherTest = "pkg/src/domains/other/atom/unit.test.ts"
  const otherMovedTest = "pkg/src/domains/other/moved/unit.test.ts"
  const oldInt = "pkg/src/domains/demo/int.test.ts"
  const newInt = "pkg/src/domains/relocated/int.test.ts"
  const classification = classifyMoveOnly([
    rename(atomMain, movedMain),
    rename(atomTest, movedTest),
    rename(otherMain, otherMoved),
    rename(otherTest, otherMovedTest),
    rename(oldInt, newInt),
  ], {
    contents: contents(
      {
        [atomMain]: identicalBody,
        [atomTest]: identicalTest,
        [otherMain]: identicalBody,
        [otherTest]: identicalTest,
        [oldInt]: "import \"./atom/main.ts\"\n",
      },
      {
        [movedMain]: identicalBody,
        [movedTest]: identicalTest,
        [otherMoved]: identicalBody,
        [otherMovedTest]: identicalTest,
        [newInt]: "import \"./moved/main.ts\"\n",
      },
    ),
  })
  assert.deepEqual(classification.atoms, [
    { from: "pkg/src/domains/demo/atom", to: "pkg/src/domains/demo/moved" },
    { from: "pkg/src/domains/other/atom", to: "pkg/src/domains/other/moved" },
  ])
  assert.deepEqual(classification.domains, [
    { from: "pkg/src/domains/demo", to: "pkg/src/domains/relocated" },
  ])
})

test("root after text is empty when the moved path is not on disk", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-classify-absent-after-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args: string[]) =>
    execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root, encoding: "utf8" })
  run("init", "-q", "-b", "main")
  run("commit", "-q", "--allow-empty", "-m", "base")
  const changes = [
  ] as FileChange[]
  changes.push({
    status: "R",
    path: "pkg/src/domains/demo/moved/main.ts",
    from: atomMain,
    similarity: 100,
    blob: null,
    fromBlob: null,
  })
  assert.deepEqual(classifyMoveOnly(changes, { root }).atoms, [
    { from: "pkg/src/domains/demo/atom", to: "pkg/src/domains/demo/moved" },
  ])
})

test("a domain-root atom move stays move-only when int tests only change imports", () => {
  const oldMain = "pkg/src/domains/demo/main.ts"
  const newMain = "pkg/src/domains/relocated/main.ts"
  const oldTest = "pkg/src/domains/demo/unit.test.ts"
  const newTest = "pkg/src/domains/relocated/unit.test.ts"
  const oldInt = "pkg/src/domains/demo/int.test.ts"
  const newInt = "pkg/src/domains/relocated/int.test.ts"
  const classification = classifyMoveOnly([
    rename(oldMain, newMain),
    rename(oldTest, newTest),
    rename(oldInt, newInt),
  ], {
    contents: contents(
      {
        [oldMain]: identicalBody,
        [oldTest]: identicalTest,
        [oldInt]: "import \"./main.ts\"\n",
      },
      {
        [newMain]: identicalBody,
        [newTest]: identicalTest,
        [newInt]: "import \"./main.ts\"\n",
      },
    ),
  })
  assert.deepEqual(classification.atoms, [
    { from: "pkg/src/domains/demo", to: "pkg/src/domains/relocated" },
  ])
  assert.deepEqual(classification.domains, [
    { from: "pkg/src/domains/demo", to: "pkg/src/domains/relocated" },
  ])
})

test("root contents read after text from disk when the diff omits a blob", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-classify-read-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args: string[]) =>
    execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root, encoding: "utf8" })
  run("init", "-q", "-b", "main")
  mkdirSync(path.dirname(path.join(root, atomMain)), { recursive: true })
  writeFileSync(path.join(root, atomMain), identicalBody)
  writeFileSync(path.join(root, atomTest), identicalTest)
  run("add", ".")
  run("commit", "-q", "-m", "base")
  const base = run("rev-parse", "HEAD").trim()
  mkdirSync(path.join(root, "pkg/src/domains/demo/moved"), { recursive: true })
  renameSync(path.join(root, atomMain), path.join(root, movedMain))
  renameSync(path.join(root, atomTest), path.join(root, movedTest))
  rmSync(path.join(root, "pkg/src/domains/demo/kept"), { recursive: true, force: true })
  run("add", "-A")
  run("commit", "-q", "-m", "move")
  const changes = readChanges(base, "HEAD", root).map((change) =>
    change.status === "R" && change.path.endsWith("main.ts") ? { ...change, blob: null } : change)
  assert.deepEqual(classifyMoveOnly(changes, { root }).atoms, [
    { from: "pkg/src/domains/demo/atom", to: "pkg/src/domains/demo/moved" },
  ])
})

test("root contents return empty string when the after path is missing", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-classify-missing-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args: string[]) =>
    execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...args], { cwd: root, encoding: "utf8" })
  run("init", "-q", "-b", "main")
  mkdirSync(path.join(root, "pkg/src/domains/demo/kept"), { recursive: true })
  writeFileSync(path.join(root, "pkg/src/domains/demo/kept/main.ts"), identicalBody)
  writeFileSync(path.join(root, "pkg/src/domains/demo/kept/unit.test.ts"), identicalTest)
  run("add", ".")
  run("commit", "-q", "-m", "base")
  const base = run("rev-parse", "HEAD").trim()
  mkdirSync(path.join(root, "pkg/src/domains/demo/moved"), { recursive: true })
  renameSync(path.join(root, "pkg/src/domains/demo/kept/main.ts"), path.join(root, "pkg/src/domains/demo/moved/main.ts"))
  renameSync(path.join(root, "pkg/src/domains/demo/kept/unit.test.ts"), path.join(root, "pkg/src/domains/demo/moved/unit.test.ts"))
  rmSync(path.join(root, "pkg/src/domains/demo/kept"), { recursive: true, force: true })
  run("add", "-A")
  run("commit", "-q", "-m", "move")
  const changes = readChanges(base, "HEAD", root).map((change) =>
    change.status === "R" ? { ...change, blob: null, path: change.path + ".missing" } : change)
  assert.deepEqual(classifyMoveOnly(changes, { root }).atoms, [])
})
