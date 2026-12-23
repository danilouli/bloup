import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { test } from "node:test"
import { typescriptMutants } from "./typescriptMutator.ts"
import type { Mutant, MutatorInput } from "./typing.ts"

const file = "packages/demo/src/domains/widget/main.ts"
const atom = "packages/demo/src/domains/widget"

function input(source: string, path = file): MutatorInput {
  return { root: "/repo", atom, file: path, source }
}

function apply(source: string, mutant: Mutant): string {
  return source.slice(0, mutant.start) + mutant.replacement + source.slice(mutant.end)
}

function changed(source: string): string[] {
  return typescriptMutants(input(source)).map((mutant) => apply(source, mutant)).sort()
}

function hash(text: string): string {
  return createHash("sha256").update(text).digest("hex")
}

function expectedId(source: string, mutant: Mutant): string {
  return hash([file, mutant.start, mutant.end, mutant.replacement, hash(apply(source, mutant))].join("\u0000"))
}

test("comparison, equality, arithmetic, and logical operators swap", () => {
  const swaps: ReadonlyArray<[string, string]> = [
    ["const a = x > y", "const a = x >= y"],
    ["const a = x >= y", "const a = x > y"],
    ["const a = x < y", "const a = x <= y"],
    ["const a = x <= y", "const a = x < y"],
    ["const a = x === y", "const a = x !== y"],
    ["const a = x !== y", "const a = x === y"],
    ["const a = x + y", "const a = x - y"],
    ["const a = x - y", "const a = x + y"],
    ["const a = x * y", "const a = x / y"],
    ["const a = x / y", "const a = x * y"],
    ["const a = x && y", "const a = x || y"],
    ["const a = x || y", "const a = x && y"],
    ["const a = x % y", "const a = x * y"],
  ]
  for (const [source, mutant] of swaps) assert.deepEqual(changed(source), [mutant])
  assert.deepEqual(changed("const a = x == y"), [])
})

test("nullish, booleans, integers, conditionals, and negation change", () => {
  assert.deepEqual(changed("const a = x ?? y"), ["const a = x"])
  assert.deepEqual(changed("const a = true"), ["const a = false"])
  assert.deepEqual(changed("const a = false"), ["const a = true"])
  assert.deepEqual(changed("const a = 1"), ["const a = 2"])
  assert.deepEqual(changed("const a = 1.5"), [])
  assert.deepEqual(changed("const a = cond ? left : right"), ["const a = cond ? right : left"])
  assert.deepEqual(changed("const a = !x"), ["const a = x"])
  assert.deepEqual(changed("const a = `idea`"), [])
})

test("if conditions, statements, strings, and arrays change", () => {
  const guard = "export function guard(x: string | undefined) { if (!x) throw new Error(\"no\"); save(x) }"
  assert.deepEqual(changed(guard), [
    "export function guard(x: string | undefined) { if (!x) ; save(x) }",
    "export function guard(x: string | undefined) { if (!x) throw new Error(\"\"); save(x) }",
    "export function guard(x: string | undefined) { if (!x) throw new Error(\"no\"); ; }",
    "export function guard(x: string | undefined) { if (false) throw new Error(\"no\"); save(x) }",
    "export function guard(x: string | undefined) { if (true) throw new Error(\"no\"); save(x) }",
    "export function guard(x: string | undefined) { if (x) throw new Error(\"no\"); save(x) }",
  ])
  assert.deepEqual(changed("if (true) go()"), ["if (false) go()", "if (true) ;"])
  assert.deepEqual(changed("const a = { kind: \"idea\" }"), ["const a = { kind: \"\" }"])
  assert.deepEqual(changed("const a = \"\""), ["const a = \"bloup\""])
  assert.deepEqual(changed("const a = [x]"), ["const a = []"])
  assert.deepEqual(changed("const a = []"), [])
})

test("type nodes and import or export declarations produce no mutant", () => {
  const source = "import { a } from \"./a.ts\"\nexport { a }\nexport type { A }\ntype T = \"x\" | 1\nconst b: T[] = []\nconst c = { \"k\": a }\n"
  assert.deepEqual(changed(source), [])
  assert.deepEqual(changed("export const a = 1\n"), ["export const a = 2\n"])
  assert.deepEqual(changed("const a = 1 as 1\n"), ["const a = 2 as 1\n"])
})

test("ids are content-addressed, sorted, and stable", () => {
  const source = "const a = 1\nconst b = 1\n"
  const first = typescriptMutants(input(source))
  const second = typescriptMutants(input(source))
  assert.equal(first.length, 2)
  assert.deepEqual(first, second)
  assert.deepEqual(first.map((mutant) => mutant.id), [...first.map((mutant) => mutant.id)].sort())
  assert.notEqual(first[0].id, first[1].id)
  assert.notEqual(first[0].start, first[1].start)
  for (const mutant of first) {
    assert.equal(mutant.atom, atom)
    assert.equal(mutant.file, file)
    assert.equal(mutant.replacement, "2")
    assert.equal(source.slice(mutant.start, mutant.end), "1")
    assert.equal(mutant.sourceHash, hash(apply(source, mutant)))
    assert.equal(mutant.id, expectedId(source, mutant))
  }
  const otherFile = typescriptMutants(input(source, "packages/demo/src/domains/widget/other.ts"))
  for (const mutant of first) {
    const other = otherFile.find((candidate) => candidate.start === mutant.start)
    assert.ok(other)
    assert.equal(other.sourceHash, mutant.sourceHash)
    assert.notEqual(other.id, mutant.id)
  }
})

test("a different replacement at the same span has a different id", () => {
  const source = "if (ready) go()"
  const forced = typescriptMutants(input(source)).filter((mutant) => mutant.replacement === "true" || mutant.replacement === "false")
  assert.equal(forced.length, 2)
  assert.equal(forced[0].start, forced[1].start)
  assert.equal(forced[0].end, forced[1].end)
  assert.notEqual(forced[0].replacement, forced[1].replacement)
  assert.notEqual(forced[0].id, forced[1].id)
  assert.notEqual(forced[0].sourceHash, forced[1].sourceHash)
})

test("two edits that produce the same file keep one mutant", () => {
  const source = "const a = !!x"
  const mutants = typescriptMutants(input(source))
  assert.equal(mutants.length, 1)
  assert.equal(apply(source, mutants[0]), "const a = !x")
  assert.equal(mutants[0].replacement, "!x")
  assert.equal(mutants[0].start, source.indexOf("!!x"))
  assert.equal(mutants[0].id, expectedId(source, mutants[0]))
})

test("the same source yields the same id list", () => {
  const source = "export function positive(n: number) {\n  return n > 0\n}\n"
  const mutants = typescriptMutants(input(source))
  assert.deepEqual(changed(source), [
    "export function positive(n: number) {\n  return n > 1\n}\n",
    "export function positive(n: number) {\n  return n >= 0\n}\n",
  ])
  assert.deepEqual(mutants.map((mutant) => mutant.id), typescriptMutants(input(source)).map((mutant) => mutant.id))
})
