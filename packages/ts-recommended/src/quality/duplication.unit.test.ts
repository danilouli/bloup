import assert from "node:assert/strict"
import { test } from "node:test"
import { duplicationProblems, type CloneGroup } from "./duplication.ts"

function group(instances: CloneGroup["instances"]): CloneGroup {
  return { instances }
}

test("a clone group that touches a listed file is reported and one that does not is ignored", async () => {
  const problems = await duplicationProblems({
    root: "/repo",
    base: "main",
    files: ["src/atom/main.ts"],
    minLines: 3,
    detect: async () => ({
      clone_groups: [
        group([
          { file: "src/old/a.ts", start_line: 1, end_line: 4 },
          { file: "src/old/b.ts", start_line: 1, end_line: 4 },
        ]),
        group([
          { file: "src/z.ts", start_line: 8, end_line: 12 },
          { file: "src/atom/main.ts", start_line: 2, end_line: 6 },
        ]),
        group([
          { file: "src/atom/main.ts", start_line: 20, end_line: 28 },
          { file: "src/b.ts", start_line: 1, end_line: 9 },
        ]),
      ],
    }),
  })
  assert.deepEqual(problems, [
    "duplication: src/atom/main.ts:20-28 = src/b.ts:1-9",
    "duplication: src/z.ts:8-12 = src/atom/main.ts:2-6",
  ])
})

test("a clone group without a line range still reports the files", async () => {
  const problems = await duplicationProblems({
    root: "/repo",
    base: "main",
    files: ["src/atom/main.ts", "src/atom/helper.ts"],
    minLines: 3,
    detect: async () => ({
      clone_groups: [
        group([
          { file: "src/atom/main.ts", start_line: 2, end_line: null },
          { file: "src/atom/helper.ts", start_line: null, end_line: null },
        ]),
      ],
    }),
  })
  assert.deepEqual(problems, ["duplication: src/atom/main.ts = src/atom/helper.ts"])
})

test("detect receives semantic mode, the base, and the minimum length", async () => {
  let seen: unknown
  const problems = await duplicationProblems({
    root: "/work",
    base: "origin/main",
    files: [],
    minLines: 4,
    detect: async (options) => {
      seen = options
      return { clone_groups: [] }
    },
  })
  assert.deepEqual(seen, { root: "/work", mode: "semantic", minLines: 4, changedSince: "origin/main" })
  assert.deepEqual(problems, [])
})
