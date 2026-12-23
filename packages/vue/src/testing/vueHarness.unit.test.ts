import assert from "node:assert/strict"
import { test } from "node:test"
import { installVueBondRecorder, type BondRecord } from "./vueHarness.ts"

type Instance = {
  $options: { __file?: string }
  $parent?: Instance
  $emit: (event: string, ...args: unknown[]) => unknown
}

function mounted(record: (entry: BondRecord) => void): (this: Instance) => void {
  let hook: ((this: Instance) => void) | undefined
  installVueBondRecorder({
    app: {
      mixin(options) {
        hook = options.mounted
      },
    },
    record,
  })
  if (hook === undefined) throw new Error("mounted hook was not installed")
  return hook
}

test("mount records parent and child __file", () => {
  const records: BondRecord[] = []
  const hook = mounted((entry) => records.push(entry))
  const parent: Instance = { $options: { __file: "packages/parent/main.vue" }, $emit: () => undefined }
  const child: Instance = { $options: { __file: "packages/child/main.vue" }, $parent: parent, $emit: () => undefined }
  hook.call(child)
  assert.deepEqual(records, [{ kind: "mount", parent: "packages/parent/main.vue", child: "packages/child/main.vue" }])
})

test("emit records the event and payload and delegates", () => {
  const records: BondRecord[] = []
  const calls: unknown[] = []
  const hook = mounted((entry) => records.push(entry))
  const parent: Instance = { $options: { __file: "packages/parent/main.vue" }, $emit: () => undefined }
  const child: Instance = {
    $options: { __file: "packages/child/main.vue" },
    $parent: parent,
    $emit(event, ...args) {
      calls.push([this, event, args])
      return "sent"
    },
  }
  hook.call(child)
  assert.equal(child.$emit("vote", { id: 1 }), "sent")
  assert.equal(child.$emit("open"), "sent")
  assert.deepEqual(calls, [
    [child, "vote", [{ id: 1 }]],
    [child, "open", []],
  ])
  assert.deepEqual(records, [
    { kind: "mount", parent: "packages/parent/main.vue", child: "packages/child/main.vue" },
    { kind: "emit", parent: "packages/parent/main.vue", child: "packages/child/main.vue", event: "vote", payload: { id: 1 } },
    { kind: "emit", parent: "packages/parent/main.vue", child: "packages/child/main.vue", event: "open", payload: undefined },
  ])
})

test("an instance without __file is skipped", () => {
  const records: BondRecord[] = []
  const hook = mounted((entry) => records.push(entry))
  const parent: Instance = { $options: { __file: "packages/parent/main.vue" }, $emit: () => "parent" }
  const bare: Instance = { $options: {}, $parent: parent, $emit: () => "bare" }
  hook.call(bare)
  assert.equal(bare.$emit("vote", 1), "bare")
  const orphan: Instance = { $options: { __file: "packages/child/main.vue" }, $emit: () => "orphan" }
  hook.call(orphan)
  const unnamed: Instance = { $options: {}, $emit: () => "unnamed" }
  const child: Instance = { $options: { __file: "packages/child/main.vue" }, $parent: unnamed, $emit: () => "child" }
  hook.call(child)
  assert.equal(child.$emit("vote", 1), "child")
  assert.deepEqual(records, [])
})
