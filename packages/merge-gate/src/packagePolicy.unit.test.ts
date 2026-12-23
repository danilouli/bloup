import assert from "node:assert/strict"
import { test } from "node:test"
import type { TraitMatch, TraitsMapMemory } from "@bloupdev/core"
import {
  checkPackagesWithAdapter,
  collectLockedVersions,
  decidePackage,
  lockedVersionsChanged,
  type PackagePolicy,
  type PackageRegistryAdapter,
} from "./packagePolicy.ts"

const DAY = 24 * 60 * 60 * 1000
const now = Date.UTC(2026, 6, 1)

const policy: PackagePolicy = {
  minAgeDays: 30,
  blacklist: ["evil-pkg"],
  exceptionsList: ["trusted-new"],
  lockedOnly: ["stripe", "@aws-sdk/*"],
}

test("decidePackage enforces blacklist, local, critical lockedOnly, exceptions, stability, and age", () => {
  assert.deepEqual(
    decidePackage({ name: "evil-pkg", version: "1.0.0", location: "package.json", firstPublishedMs: now - 100 * DAY }, policy, now),
    { ok: false, reason: "blacklist" },
  )
  assert.deepEqual(
    decidePackage(
      { name: "stripe", version: "14.0.0", location: "packages/apps/api/package.json", firstPublishedMs: now - 100 * DAY },
      policy,
      now,
      { isCriticalLocation: (loc) => loc.startsWith("packages/capabilities/") },
    ),
    { ok: false, reason: "locked-only" },
  )
  assert.deepEqual(
    decidePackage(
      { name: "stripe", version: "14.0.0", location: "packages/capabilities/payment/package.json", firstPublishedMs: now - 100 * DAY },
      policy,
      now,
      { isCriticalLocation: (loc) => loc.startsWith("packages/capabilities/") },
    ),
    { ok: true, reason: "default" },
  )
  assert.deepEqual(
    decidePackage({ name: "fresh", version: "1.0.0-beta.1", location: "package.json", firstPublishedMs: now - 100 * DAY }, policy, now),
    { ok: false, reason: "unstable" },
  )
  assert.deepEqual(
    decidePackage({ name: "fresh", version: "1.0.0", location: "package.json", firstPublishedMs: now - 5 * DAY }, policy, now),
    { ok: false, reason: "too-new" },
  )
})

test("checkPackagesWithAdapter uses critical trait memory for lockedOnly locations", async () => {
  const memory: TraitsMapMemory = new Map([
    ["packages/capabilities/payment", new Map<string, TraitMatch>([["critical", [true, { mode: "locked", reason: "protected-path" }]]])],
  ])
  const adapter: PackageRegistryAdapter = {
    readDependencies: () => [
      { name: "stripe", version: "14.0.0", location: "packages/capabilities/payment/package.json" },
      { name: "@aws-sdk/client-s3", version: "3.1.0", location: "packages/apps/api/package.json" },
      { name: "local-lib", version: "workspace:*", location: "packages/apps/api/package.json" },
    ],
    firstPublishedMs: async () => now - 100 * DAY,
    isLocal: (_name, version) => version.startsWith("workspace:"),
  }
  const failures = await checkPackagesWithAdapter("HEAD", policy, adapter, { now, memory })
  assert.deepEqual(failures, ["packages/apps/api/package.json: @aws-sdk/client-s3@3.1.0 (locked-only)"])

  const before = collectLockedVersions([{ name: "stripe", version: "14.0.0", location: "package.json" }], policy.lockedOnly)
  const after = collectLockedVersions([{ name: "stripe", version: "15.0.0", location: "package.json" }], policy.lockedOnly)
  assert.deepEqual(lockedVersionsChanged(before, after, policy.lockedOnly), ["stripe"])
})
