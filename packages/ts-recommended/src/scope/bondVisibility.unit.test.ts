import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import type { Path } from "@bloupdev/core"
import { writeProject } from "../testing/writeProject.ts"
import { bondVisibility } from "../index.ts"

const guardDomain = "packages/guards/architecture-sdlc/src/domains/guardChecks"
const guardScenario = `${guardDomain}/int.test.ts`
const guardAtom = `${guardDomain}/runGuardChecks`
const otherMain = "packages/guards/architecture-sdlc/src/domains/otherDomain/main.ts"

const dynamicImport = (file: string) => `${file}: integration tests must not use dynamic imports`
const siblingAtom = (file: string) => `${file}: do not import a sibling atom directly; use the domain barrel`

function project(t: TestContext, files: Record<string, string>): string {
  return writeProject(t, {
    "package.json": JSON.stringify({ private: true, type: "module" }),
    ...files,
  })
}

function pathsOf(files: Record<string, string>): Path[] {
  const owned = Object.keys(files).filter((file) => !file.endsWith("/") && !file.startsWith("node_modules/"))
  return [
    { path: "packages", type: "folder" },
    ...owned.map((file): Path => ({ path: file, type: "file" })),
  ]
}

async function checkProject(t: TestContext, files: Record<string, string>, options?: Parameters<typeof bondVisibility>[0]) {
  const root = project(t, files)
  const visibility = options === undefined ? bondVisibility() : bondVisibility(options)
  return visibility({ root, scopePath: "", paths: pathsOf(files), getTraits: () => new Map() })
}

function guardFiles(scenario: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    [`${guardDomain}/index.ts`]: "export { runGuardChecks } from \"./runGuardChecks/index.ts\"\n",
    [`${guardAtom}/index.ts`]: "export { runGuardChecks } from \"./main.ts\"\n",
    [`${guardAtom}/main.ts`]: "export function runGuardChecks() {\n  return undefined\n}\n",
    [`${guardAtom}/unit.test.ts`]: "import { runGuardChecks } from \"./main.ts\"\nvoid runGuardChecks\n",
    [`${guardAtom}/typing.ts`]: "export type GuardCheck = { name: string }\n",
    [otherMain]: "export const outside = 1\n",
    [guardScenario]: scenario,
    ...extra,
  }
}

test("a TypeScript import type and a string that looks like import() do not report", async (t) => {
  const file = "packages/capabilities/cloud/src/domains/cloud/int.test.ts"
  const source = `import { test } from "node:test"

const sample = "import('./hidden.ts')"
type Loaded = typeof import("./x.ts")

function tempDir(t: import("node:test").TestContext): string {
  void sample
  void (undefined as Loaded | undefined)
  return t.name
}

void test
void tempDir
`
  assert.deepEqual(await checkProject(t, { [file]: source }), [true])
})

test("a real import() reports once when the same integration test also has an import type", async (t) => {
  const file = "packages/injectables/decision-store/src/domains/decisionRound/int.test.ts"
  const source = `import { test } from "node:test"

const sample = "import('./hidden.ts')"

export function prepare(t: import("node:test").TestContext): Promise<unknown> {
  void test
  void sample
  return import("./x.ts")
}
`
  const files = {
    [file]: source,
    "packages/injectables/decision-store/src/domains/decisionRound/x.ts": "export const value = 1\n",
  }
  assert.deepEqual(await checkProject(t, files), [false, [dynamicImport(file)]])
})

test("require() in an integration test reports a dynamic import", async (t) => {
  const file = "packages/connectors/secrets/src/domains/secrets/int.test.ts"
  const source = `import { test } from "node:test"

function tempDir(t: import("node:test").TestContext): unknown {
  void t
  return require("./x.ts")
}

void test
`
  const files = {
    [file]: source,
    "packages/connectors/secrets/src/domains/secrets/x.ts": "export const value = 1\n",
  }
  assert.deepEqual(await checkProject(t, files), [false, [dynamicImport(file)]])
})

test("a support test under int.test that lazily imports a package reports a dynamic import", async (t) => {
  const file = "packages/apps/api/src/domains/http/int.test/cases/boundOpsAndTimers.test.ts"
  const source = `import { test } from "node:test"

test("createApi accepts already-bound decision-round ops", async () => {
  const { bindDecisionRound } = await import("@bloup/decision-round")
  return bindDecisionRound
})
`
  assert.deepEqual(await checkProject(t, { [file]: source }), [false, [dynamicImport(file)]])
})

test("a dynamic import in application code is not an integration-test import", async (t) => {
  const file = "packages/apps/api/src/domains/http/createApi/main.ts"
  const source = "export const load = () => import(\"@bloup/decision-round\")\n"
  assert.deepEqual(await checkProject(t, { [file]: source }), [true])
})

test("a scenario that imports a sibling atom main.ts must use the domain barrel", async (t) => {
  const source = "import { runGuardChecks, type GuardCheck, type GuardContext, type GuardStage } from \"./runGuardChecks/main.ts\"\n"
  assert.deepEqual(await checkProject(t, guardFiles(source)), [false, [siblingAtom(guardScenario)]])
})

test("a scenario that imports a sibling atom unit.test.ts must use the domain barrel", async (t) => {
  const source = "import { runGuardChecks } from \"./runGuardChecks/unit.test.ts\"\n"
  assert.deepEqual(await checkProject(t, guardFiles(source)), [false, [siblingAtom(guardScenario)]])
})

test("a scenario may import the domain barrel, an atom barrel, a typing module, and another domain", async (t) => {
  const source = `import { runGuardChecks, type GuardCheck, type GuardContext, type GuardStage } from "./index.ts"
import { runGuardChecks as fromAtom } from "./runGuardChecks/index.ts"
import type { GuardCheck as GuardCheckType } from "./runGuardChecks/typing.ts"
import { outside } from "../otherDomain/main.ts"

void runGuardChecks
void fromAtom
void outside
type Used = GuardCheck | GuardContext | GuardStage | GuardCheckType
void (undefined as Used | undefined)
`
  assert.deepEqual(await checkProject(t, guardFiles(source)), [true])
})

test("a support file under int.test may import a sibling atom", async (t) => {
  const support = `${guardDomain}/int.test/cases/helper.test.ts`
  const files = guardFiles(
    "import { runGuardChecks } from \"./index.ts\"\n",
    { [support]: "import { runGuardChecks } from \"../../runGuardChecks/main.ts\"\n" },
  )
  assert.deepEqual(await checkProject(t, files), [true])
})
