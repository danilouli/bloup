import assert from "node:assert/strict"
import { appendFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import { listenBond, renderBond } from "@bloupdev/ts-recommended"
import { writeProject } from "../testing/writeProject.ts"
import { vueBonds } from "../bonds/vueBonds.ts"
import { installVueBondRecorder } from "../testing/vueHarness.ts"
import {
  fileBondRecorder,
  readBondRecords,
  renderAndListenProblems,
  type BondRecord,
} from "./bondRecords.ts"

const domain = "src/domains/demo"
const parent = "src/domains/parent"
const child = "src/domains/child"
const at = { file: `${parent}/main.vue`, start: 0, end: 4 }

function render() {
  return renderBond({ from: parent, to: child, at })
}

function listen(event = "vote") {
  return listenBond({ from: parent, to: child, event, at })
}

function problems(bonds: Parameters<typeof renderAndListenProblems>[0]["bonds"], records: readonly BondRecord[]): string[] {
  return renderAndListenProblems({ domain, bonds, records })
}

test("a mount record satisfies the render bond", () => {
  assert.deepEqual(problems([render()], [{ kind: "mount", parent, child }]), [])
})

test("a render bond without that child fails with the parent and child", () => {
  assert.deepEqual(problems([render()], [{ kind: "mount", parent, child: "other" }]), [
    `${domain}: render bond ${parent} -> ${child} did not run`,
  ])
})

test("an emit with the event satisfies the listen bond", () => {
  assert.deepEqual(problems([listen()], [{ kind: "emit", parent, child, event: "vote", payload: { id: 1 } }]), [])
})

test("a different event does not satisfy the listen bond", () => {
  const records: BondRecord[] = [
    { kind: "mount", parent: `${parent}/main.vue`, child: `${child}/main.vue` },
    { kind: "emit", parent: `${parent}/main.vue`, child: `${child}/main.vue`, event: "open", payload: 1 },
  ]
  assert.deepEqual(problems([render(), listen()], records), [
    `${domain}: listen bond ${parent} -> ${child} (vote) did not run`,
  ])
})

test("a record for another parent does not satisfy the bonds", () => {
  const records: BondRecord[] = [
    { kind: "mount", parent: "other", child },
    { kind: "emit", parent: "other", child, event: "vote", payload: true },
  ]
  assert.deepEqual(problems([render(), listen()], records), [
    `${domain}: listen bond ${parent} -> ${child} (vote) did not run`,
    `${domain}: render bond ${parent} -> ${child} did not run`,
  ])
})

test("extra records are ignored", () => {
  const records: BondRecord[] = [
    { kind: "mount", parent: "other", child: "nope" },
    { kind: "mount", parent, child },
    { kind: "emit", parent, child, event: "open", payload: 2 },
    { kind: "emit", parent, child, event: "vote", payload: 0 },
  ]
  assert.deepEqual(problems([render(), listen()], records), [])
})

test("a malformed line is ignored and a missing file is empty", (t) => {
  assert.deepEqual(readBondRecords(path.join(writeProject(t, {}), "absent.ndjson")), [])
  const file = path.join(writeProject(t, {}), "records.ndjson")
  writeFileSync(file, [
    "not-json",
    JSON.stringify({ kind: "mount" }),
    JSON.stringify({ kind: "nope", parent, child }),
    JSON.stringify({ kind: "mount", parent, child }),
    "",
  ].join("\n"))
  assert.deepEqual(readBondRecords(file), [{ kind: "mount", parent, child }])
  assert.deepEqual(problems([render()], readBondRecords(file)), [])
})

test("fileBondRecorder creates the folder and appends one json line", (t) => {
  const file = path.join(writeProject(t, {}), "nested", "out", "records.ndjson")
  const write = fileBondRecorder(file)
  write({ kind: "mount", parent, child })
  write({ kind: "emit", parent, child, event: "vote", payload: false })
  assert.deepEqual(readBondRecords(file), [
    { kind: "mount", parent, child },
    { kind: "emit", parent, child, event: "vote", payload: false },
  ])
})

type Instance = {
  $options: { __file?: string }
  $parent?: Instance
  $emit: (event: string, ...args: unknown[]) => unknown
}

function mounted(record: (entry: BondRecord) => void): (this: Instance) => void {
  let hook: ((this: Instance) => void) | undefined
  installVueBondRecorder({
    app: { mixin(options) { hook = options.mounted } },
    record,
  })
  if (hook === undefined) throw new Error("mounted hook was not installed")
  return hook
}

test("a fixture component matches harness records, and dropping the child or the listener fails", (t) => {
  const parentAtom = "packages/app/src/domains/parent"
  const childAtom = "packages/app/src/domains/child"
  const source = [
    "<script setup lang=\"ts\">",
    "import Cart from \"../child/main.vue\"",
    "</script>",
    "<template>",
    "  <Cart @vote=\"cast\" />",
    "</template>",
    "",
  ].join("\n")
  const root = writeProject(t, {
    [`${childAtom}/main.vue`]: "<template><span /></template>\n",
    [`${parentAtom}/main.vue`]: source,
  })
  const bonds = vueBonds({ root, atom: parentAtom, source })
  const listen = bonds.find((bond) => bond.kind === "listen")
  assert.deepEqual(bonds.map((bond) => bond.kind), ["render", "listen"])
  assert.equal(listen?.kind === "listen" ? listen.metadata.event : undefined, "vote")

  const file = path.join(root, "records.ndjson")
  const hook = mounted(fileBondRecorder(file))
  const parentInstance: Instance = { $options: { __file: `${parentAtom}/main.vue` }, $emit: () => undefined }
  const bare: Instance = { $options: {}, $parent: parentInstance, $emit: () => "bare" }
  hook.call(bare)
  assert.equal(bare.$emit("vote", 1), "bare")
  const childInstance: Instance = {
    $options: { __file: `${childAtom}/main.vue` },
    $parent: parentInstance,
    $emit: () => "sent",
  }
  hook.call(childInstance)
  assert.equal(childInstance.$emit("vote", { id: 1 }), "sent")
  appendFileSync(file, "not-json\n")
  const records = readBondRecords(file)
  assert.deepEqual(records, [
    { kind: "mount", parent: `${parentAtom}/main.vue`, child: `${childAtom}/main.vue` },
    { kind: "emit", parent: `${parentAtom}/main.vue`, child: `${childAtom}/main.vue`, event: "vote", payload: { id: 1 } },
  ])
  assert.deepEqual(renderAndListenProblems({ domain: "packages/app", bonds, records }), [])
  assert.deepEqual(renderAndListenProblems({
    domain: "packages/app",
    bonds,
    records: records.filter((record) => record.kind !== "mount"),
  }), [`packages/app: render bond ${parentAtom} -> ${childAtom} did not run`])
  assert.deepEqual(renderAndListenProblems({
    domain: "packages/app",
    bonds,
    records: records.filter((record) => record.kind !== "emit"),
  }), [`packages/app: listen bond ${parentAtom} -> ${childAtom} (vote) did not run`])
})
