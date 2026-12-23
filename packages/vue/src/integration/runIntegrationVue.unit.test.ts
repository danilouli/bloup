import assert from "node:assert/strict"
import { test } from "node:test"
import { callBond, listenBond, renderBond } from "@bloupdev/ts-recommended"
import { writeProject } from "../testing/writeProject.ts"
import { fileBondRecorder, runIntegrationVue } from "../index.ts"

const nodeTest = {
  command: process.execPath,
  args: ["--experimental-strip-types", "--test"],
  testFile: "int.test.ts",
}

const domain = "src/domains/demo"
const parent = `${domain}/parent`
const child = `${domain}/child`
const at = { file: `${parent}/main.vue`, start: 0, end: 4 }

function render() {
  return renderBond({ from: parent, to: child, at })
}

function listen() {
  return listenBond({ from: parent, to: child, event: "vote", at })
}

test("no render or listen bonds returns without running", () => {
  let ran = false
  const result = runIntegrationVue({
    root: ".",
    domain,
    test: nodeTest,
    bonds: [callBond({ from: parent, to: child, at })],
    timeoutMs: 1000,
    run: () => {
      ran = true
      return false
    },
  })
  assert.equal(ran, false)
  assert.deepEqual(result, { ok: true, problems: [] })
})

test("a matching record passes", () => {
  const result = runIntegrationVue({
    root: ".",
    domain,
    test: nodeTest,
    bonds: [callBond({ from: parent, to: child, at }), render(), listen()],
    timeoutMs: 1000,
    run: ({ recordFile }) => {
      const write = fileBondRecorder(recordFile)
      write({ kind: "mount", parent, child })
      write({ kind: "emit", parent, child, event: "vote", payload: 1 })
      return true
    },
  })
  assert.deepEqual(result, { ok: true, problems: [] })
})

test("a missing record fails", () => {
  const result = runIntegrationVue({
    root: ".",
    domain,
    test: nodeTest,
    bonds: [render(), listen()],
    timeoutMs: 1000,
    run: () => true,
  })
  assert.deepEqual(result, {
    ok: false,
    problems: [
      `${domain}: listen bond ${parent} -> ${child} (vote) did not run`,
      `${domain}: render bond ${parent} -> ${child} did not run`,
    ],
  })
})

test("a failing test fails", () => {
  const result = runIntegrationVue({
    root: ".",
    domain,
    test: nodeTest,
    bonds: [render(), listen()],
    timeoutMs: 1000,
    run: () => false,
  })
  assert.deepEqual(result, { ok: false, problems: [`${domain}: integration test failed`] })
})

function recordingTest(): string {
  const line = JSON.stringify(JSON.stringify({ kind: "mount", parent, child }) + "\n")
  return [
    "import { appendFileSync } from \"node:fs\"",
    "import { test } from \"node:test\"",
    "test(\"records the mount\", () => {",
    "  const file = process.env.BLOUP_BOND_RECORD",
    "  if (typeof file !== \"string\") throw new Error(\"missing BLOUP_BOND_RECORD\")",
    `  appendFileSync(file, ${line})`,
    "})",
    "",
  ].join("\n")
}

test("the default run reads the record file the domain test writes", (t) => {
  const root = writeProject(t, { [`${domain}/int.test.ts`]: recordingTest() })
  const result = runIntegrationVue({
    root,
    domain,
    test: nodeTest,
    bonds: [render()],
    timeoutMs: 30000,
  })
  assert.deepEqual(result, { ok: true, problems: [] })
})
