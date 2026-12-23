import assert from "node:assert/strict"
import { test } from "node:test"
import type { Json, TraitMatch, TraitsMapMemory } from "@bloupdev/core"
import {
  createCriticalTrait,
  evaluateTraitAutoMerge,
  isCriticalInMemory,
} from "./criticalTrait.ts"

function memoryOf(entries: Record<string, Record<string, Json>>): TraitsMapMemory {
  const memory: TraitsMapMemory = new Map()
  for (const [file, traits] of Object.entries(entries)) {
    const map = new Map<string, TraitMatch>()
    for (const [name, data] of Object.entries(traits)) {
      map.set(name, [true, data])
    }
    memory.set(file, map)
  }
  return memory
}

test("createCriticalTrait classifies locked, add-only, blow-up, and exceptions", async () => {
  const trait = createCriticalTrait({
    locked: ["packages/capabilities/**", ".lumpcode/**"],
    addOnly: ["packages/**/ruleset.json"],
    exceptions: [".lumpcode/lumps/*/backlogItems/**"],
    requiresDocByPattern: { "packages/capabilities/**": "CAPABILITIES_DEMANDS.md" },
  })
  const run = (file: string) => trait.check({
    path: { path: file, type: "file" },
    content: [{ path: { path: file, type: "file" }, text: "" }],
    root: "/repo",
    checkTrait: async () => undefined,
  })

  assert.deepEqual(await run("packages/capabilities/auth/main.ts"), [
    true,
    { mode: "locked", reason: "protected-path", requiresDoc: "CAPABILITIES_DEMANDS.md" },
  ])
  assert.deepEqual(await run("packages/libs/ui/ruleset.json"), [
    true,
    { mode: "add-only", reason: "protected-change" },
  ])
  assert.deepEqual(await run(".lumpcode/lumps/arch/backlogItems/todo/t1/desc.yml"), [
    false,
    {},
    ["matched critical exception"],
  ])
  assert.deepEqual(await run("packages/apps/api/blow-up.json"), [
    true,
    { mode: "locked", reason: "blow-up" },
  ])
})

test("evaluateTraitAutoMerge checks base and head, inherits ancestor folders, and respects add-only and typeOnlyExempt", () => {
  const baseMemory = memoryOf({
    "packages/capabilities/auth": { critical: { mode: "locked", reason: "protected-path" } },
    "packages/libs/ui/ruleset.json": { critical: { mode: "add-only", reason: "protected-change" } },
    "packages/core/extensions/src/result.ts": {
      "reachable-critical": { mode: "locked", reason: "reachable-from", typeOnlyExempt: true },
    },
    "packages/guards/old.ts": { critical: { mode: "locked", reason: "protected-path" } },
  })
  // Simulate an untrusted head that tried to un-mark packages/capabilities/auth
  const headMemory = memoryOf({
    "packages/libs/new/ruleset.json": { critical: { mode: "add-only", reason: "protected-change" } },
    "packages/core/extensions/src/result.ts": {
      "reachable-critical": { mode: "locked", reason: "reachable-from", typeOnlyExempt: true },
    },
  })

  // 1. Adding an add-only file + type-only edit to a reachable extension auto-merges cleanly
  const clean = evaluateTraitAutoMerge({
    changes: [
      { status: "A", path: "packages/libs/new/ruleset.json" },
      { status: "M", path: "packages/core/extensions/src/result.ts" },
    ],
    baseMemory,
    headMemory,
    isTypeOnly: (change) => change.path === "packages/core/extensions/src/result.ts",
  })
  assert.deepEqual(clean, { blocked: false, blowup: false, blockers: [] })

  // 2. Editing a file inside a critical folder atom, deleting a critical file, modifying add-only, or runtime-editing reachable all block
  const blocked = evaluateTraitAutoMerge({
    changes: [
      { status: "M", path: "packages/capabilities/auth/src/main.ts" },
      { status: "D", path: "packages/guards/old.ts" },
      { status: "M", path: "packages/libs/ui/ruleset.json" },
      { status: "M", path: "packages/core/extensions/src/result.ts" },
      { status: "A", path: "tickets/t1/blow-up.json" },
    ],
    baseMemory,
    headMemory,
    isTypeOnly: () => false,
  })
  assert.equal(blocked.blocked, true)
  assert.equal(blocked.blowup, true)
  assert.deepEqual(blocked.blockers.map((b) => [b.path, b.reason]), [
    ["packages/capabilities/auth/src/main.ts", "protected-path"],
    ["packages/guards/old.ts", "protected-path"],
    ["packages/libs/ui/ruleset.json", "protected-change"],
    ["packages/core/extensions/src/result.ts", "reachable-from"],
    ["tickets/t1/blow-up.json", "blow-up"],
  ])
  assert.equal(isCriticalInMemory(baseMemory, "packages/capabilities/auth/src/deep/file.ts"), true)
  assert.equal(isCriticalInMemory(baseMemory, "packages/apps/api/src/main.ts"), false)
})
