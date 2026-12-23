import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import type { Json, TraitMatch } from "@bloupdev/core"
import { writeProject } from "../testing/writeProject.ts"
import { createTraitMemory, writeTraitMemory } from "../testing/traitMemory.ts"
import { callBonds } from "../bonds/callBonds.ts"
import type { Bond } from "../bonds/typing.ts"
import { defaultConfig } from "../config.ts"
import { readMutationProof } from "../mutation/proof.ts"
import { runDomainIntegration } from "./runDomainIntegration.ts"

const domain = "src/domains/demo"
const used = `${domain}/used`
const idle = `${domain}/idle`
const usedSource = "import { idle } from \"../idle/main.ts\"\nexport const used = (): number => idle()\n"
const idleSource = "export const idle = (): number => 2\n"

function traitsSource(): string {
  const href = new URL("../traits/index.ts", import.meta.url).href
  return `export { default } from ${JSON.stringify(href)}\n`
}

function suite(assertion: string): string {
  return [
    "import assert from \"node:assert/strict\"",
    "import { test } from \"node:test\"",
    "import { idle } from \"./idle/main.ts\"",
    "import { used } from \"./used/main.ts\"",
    "test(\"runs\", () => {",
    `  ${assertion}`,
    "})",
    "",
  ].join("\n")
}

function held(data: Json): TraitMatch {
  return [true, data]
}

function shape(atom: string, bonds: readonly Bond[]): Json {
  return {
    entry: `${atom}/main.ts`,
    executionKind: "logic",
    files: ["main.ts"],
    folders: [],
    missing: [],
    unexpected: [],
    bonds,
  } as unknown as Json
}

function remember(root: string, bonds: readonly Bond[]): void {
  const memory = createTraitMemory()
  memory.set(domain, new Map([["domain", held({
    atoms: [idle, used],
    files: ["index.ts", "int.test.ts"],
    folders: ["idle", "used"],
    missing: [],
    unexpected: [],
    bonds,
  } as unknown as Json)]]))
  memory.set(used, new Map([["function", held(shape(used, bonds))]]))
  memory.set(idle, new Map([["function", held(shape(idle, []))]]))
  writeTraitMemory(root, memory)
}

async function execute(t: TestContext, assertion: string): Promise<{ root: string; code: number; lines: string[] }> {
  const root = writeProject(t, {
    "package.json": "{\"type\":\"module\"}\n",
    ".bloup/traits/index.ts": traitsSource(),
    [`${domain}/index.ts`]: "export const demo = 1\n",
    [`${domain}/int.test.ts`]: suite(assertion),
    [`${used}/main.ts`]: usedSource,
    [`${idle}/main.ts`]: idleSource,
  })
  const bonds = callBonds({
    root,
    atom: used,
    content: [{ path: { path: `${used}/main.ts`, type: "file" }, text: usedSource }],
  })
  assert.equal(bonds.length, 1)
  assert.equal(bonds[0]?.kind, "call")
  remember(root, bonds)
  const lines: string[] = []
  const code = await runDomainIntegration({
    root,
    ticketDir: path.join(root, "ticket"),
    domain,
    config: defaultConfig,
    timeoutMs: 30_000,
    log: (line) => lines.push(line),
  })
  assert.equal(readFileSync(path.join(root, used, "main.ts"), "utf8"), usedSource)
  return { root, code, lines }
}

test("a weak integration test leaves a wiring survivor and returns 1", async (t) => {
  const result = await execute(t, "used(); assert.equal(typeof idle, \"function\")")
  const proof = readMutationProof(path.join(result.root, "ticket")).atoms[domain]
  assert.equal(result.code, 1)
  assert.deepEqual(result.lines, [`${domain}: integration mutation score 0, limit 80 (killed 0/1)`])
  assert.equal(proof?.events[0]?.outcome, "survived")
  assert.equal(proof?.originalMainHash, proof?.finalMainHash)
  assert.equal(proof?.integrationTest, `${domain}/int.test.ts`)
  assert.equal(proof?.originalTestHash, proof?.finalTestHash)
  assert.equal(proof?.originalIntegrationTestHash, proof?.finalIntegrationTestHash)
})

test("a strong integration test kills the wiring mutant and returns 0", async (t) => {
  const result = await execute(t, "assert.equal(used(), 2)")
  const proof = readMutationProof(path.join(result.root, "ticket")).atoms[domain]
  assert.equal(result.code, 0)
  assert.deepEqual(result.lines, [])
  assert.equal(proof?.events[0]?.outcome, "killed")
  assert.equal(proof?.events[0]?.mutantHash?.length, 64)
  assert.equal(proof?.sampled, true)
  assert.equal(proof?.events[0]?.originalPass, true)
})
