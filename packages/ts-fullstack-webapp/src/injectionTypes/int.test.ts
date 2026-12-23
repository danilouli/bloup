import assert from "node:assert/strict"
import { test } from "node:test"
import { domainDuplicatesDriverProblems } from "./domainDuplicatesDriverProblems/index.ts"
import { implementationSatisfiesProblems } from "./implementationSatisfiesProblems/index.ts"
import {
  badFactoryFile,
  domainBatchFile,
  fixtureRepo,
} from "./int.test/fixtureRepo.ts"

test("a fixture workspace reports the bare injectable and the domain Batch copy", (t) => {
  const root = fixtureRepo(t)
  assert.deepEqual(implementationSatisfiesProblems(root), [
    `${badFactoryFile}: createBarePayment satisfies no core/domain port or driver contract`,
  ])
  assert.deepEqual(domainDuplicatesDriverProblems(root), [
    `${domainBatchFile}: Batch has the shape of @bloup/driver-libsql:Batch; a technical contract lives in its driver`,
  ])
})
