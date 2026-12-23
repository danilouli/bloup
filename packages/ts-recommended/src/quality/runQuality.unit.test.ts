import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import { createTraitMemory, writeTraitMemory } from "../testing/traitMemory.ts"
import { writeProject } from "../testing/writeProject.ts"
import traits from "../traits/index.ts"
import { runQuality } from "./runQuality.ts"

const today = {
  quality: { maxCyclomatic: 6, maxCognitive: 6, maxParams: 3, maxLines: 120, minCloneLines: 3, unitCoverage: 100 },
  mutation: { samplePerAtom: 10, samplePerIntegrationTest: 5, minScore: 80, maxRepairsPerSurvivor: 3 },
}

const nodeUnit = {
  command: "node",
  args: ["--experimental-strip-types", "--test"],
  testFile: "unit.test.ts",
}

const branched = "export function choose(flag: boolean): string {\n  if (flag) return \"yes\"\n  return \"no\"\n}\n"

const oneBranch = [
  "import assert from \"node:assert/strict\"",
  "import { test } from \"node:test\"",
  "import { choose } from \"./main.ts\"",
  "test(\"true\", () => assert.equal(choose(true), \"yes\"))",
  "",
].join("\n")

const bothBranches = [
  "import assert from \"node:assert/strict\"",
  "import { test } from \"node:test\"",
  "import { choose } from \"./main.ts\"",
  "test(\"both\", () => {",
  "  assert.equal(choose(true), \"yes\")",
  "  assert.equal(choose(false), \"no\")",
  "})",
  "",
].join("\n")

const messy = [
  "export function messy(a: boolean, b: boolean, c: boolean, d: boolean): number {",
  "  let n = 0",
  "  if (a) n += 1",
  "  if (b) n += 2",
  "  if (c) n += 4",
  "  if (d) n += 8",
  "  if (a && b) n += 16",
  "  if (c && d) n += 32",
  "  if (a && c) n += 64",
  "  return n",
  "}",
  "",
].join("\n")

const clone = [
  "export function copied(value: number): number {",
  "  const doubled = value * 2",
  "  const shifted = doubled + 1",
  "  const wrapped = shifted % 7",
  "  const named = wrapped + doubled",
  "  const scaled = named * wrapped",
  "  return scaled",
  "}",
  "",
].join("\n")

const traitsSource = `export { default } from ${JSON.stringify(new URL("../traits/index.ts", import.meta.url).href)}\n`

function git(root: string, args: readonly string[]): void {
  const result = spawnSync("git", [...args], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com",
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "commit.gpgsign",
      GIT_CONFIG_VALUE_0: "false",
    },
  })
  if (result.status !== 0) throw new Error(result.stderr || result.stdout)
}

function project(t: TestContext, files: Record<string, string>): string {
  const root = writeProject(t, {
    "package.json": "{\"type\":\"module\"}\n",
    ".bloup/traits/index.ts": traitsSource,
    ...files,
  })
  writeTraitMemory(root, createTraitMemory())
  git(root, ["init", "-b", "main"])
  git(root, ["add", "-A"])
  git(root, ["commit", "-m", "base"])
  return root
}

function addFile(root: string, file: string, text: string): void {
  const absolute = path.join(root, file)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, text)
}

async function execute(
  root: string,
  atoms: readonly {
    path: string
    entry: string
    test?: typeof nodeUnit
    coverage: boolean
    files: string[]
  }[],
  base = "HEAD",
): Promise<string[]> {
  const lines: string[] = []
  const code = await runQuality({
    root,
    base,
    config: today,
    timeoutMs: 30000,
    log: (line) => lines.push(line),
    load: () => ({ memory: createTraitMemory(), traits }),
    select: () => atoms.map((atom) => ({ ...atom })),
  })
  return [`${code}`, ...lines]
}

test("a missing traits cache returns 1 and names bloup check traits before selection", async (t) => {
  const root = writeProject(t, { ".bloup/traits/index.ts": traitsSource })
  let selected = false
  const lines: string[] = []
  const code = await runQuality({
    root,
    base: "HEAD",
    config: today,
    timeoutMs: 30000,
    log: (line) => lines.push(line),
    select: () => {
      selected = true
      return []
    },
  })
  assert.equal(selected, false)
  assert.equal(code, 1)
  assert.deepEqual(lines, ["traits cache not found: run bloup check traits"])
})

test("a clean covered atom returns 0 and prints nothing", async (t) => {
  const atom = "src/choose"
  const root = project(t, {
    [`${atom}/main.ts`]: branched,
    [`${atom}/index.ts`]: "export { choose } from \"./main.ts\"\n",
    [`${atom}/typing.ts`]: "export type Choice = string\n",
    [`${atom}/unit.test.ts`]: bothBranches,
  })
  assert.deepEqual(await execute(root, [{
    path: atom,
    entry: `${atom}/main.ts`,
    test: nodeUnit,
    coverage: true,
    files: [`${atom}/index.ts`, `${atom}/main.ts`, `${atom}/typing.ts`],
  }]), ["0"])
})

test("an uncovered branch prints the coverage line and returns 1", async (t) => {
  const atom = "src/choose"
  // The untaken return is an uncovered line; the missed branch stays at 50.
  const root = project(t, {
    [`${atom}/main.ts`]: branched,
    [`${atom}/index.ts`]: "export { choose } from \"./main.ts\"\n",
    [`${atom}/typing.ts`]: "export type Choice = string\n",
    [`${atom}/unit.test.ts`]: oneBranch,
  })
  assert.deepEqual(await execute(root, [{
    path: atom,
    entry: `${atom}/main.ts`,
    test: nodeUnit,
    coverage: true,
    files: [`${atom}/index.ts`, `${atom}/main.ts`, `${atom}/typing.ts`],
  }]), ["1", `${atom}/main.ts: unit coverage lines 75, branches 50, limit 100 (from ${atom})`])
})

test("coverage false does not measure an uncovered branch", async (t) => {
  const atom = "src/choose"
  const root = project(t, {
    [`${atom}/main.ts`]: branched,
    [`${atom}/unit.test.ts`]: oneBranch,
  })
  assert.deepEqual(await execute(root, [{
    path: atom,
    entry: `${atom}/main.ts`,
    test: nodeUnit,
    coverage: false,
    files: [`${atom}/main.ts`],
  }]), ["0"])
})

test("a function over the complexity limit prints the health line and returns 1", async (t) => {
  const atom = "src/atom"
  const root = project(t, { [`${atom}/main.ts`]: messy })
  assert.deepEqual(await execute(root, [{
    path: atom,
    entry: `${atom}/main.ts`,
    coverage: false,
    files: [`${atom}/main.ts`],
  }]), ["1", `${atom}/main.ts:1 messy cyclomatic 11 cognitive 10 params 4 lines 11`])
})

test("duplication runs once over the changed files and returns 1", async (t) => {
  const root = project(t, {})
  git(root, ["checkout", "-b", "clones"])
  addFile(root, "src/a/copied.ts", clone)
  addFile(root, "src/b/copied.ts", clone)
  git(root, ["add", "-A"])
  git(root, ["commit", "-m", "clones"])
  const lines = await execute(root, [
    { path: "src/a", entry: "src/a/copied.ts", coverage: false, files: ["src/a/copied.ts"] },
    { path: "src/b", entry: "src/b/copied.ts", coverage: false, files: ["src/b/copied.ts"] },
  ], "main")
  assert.deepEqual(lines, ["1", "duplication: src/a/copied.ts:1-7 = src/b/copied.ts:1-7"])
})
