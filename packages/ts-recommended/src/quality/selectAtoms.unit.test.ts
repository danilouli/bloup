import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import type { Json, TraitMatch, TraitsMapMemory } from "@bloupdev/core"
import { writeProject } from "../testing/writeProject.ts"
import { selectChangedAtoms, type SelectedAtom } from "./selectAtoms.ts"

const nodeUnit = {
  command: "node",
  args: ["--experimental-strip-types", "--test"],
  testFile: "unit.test.ts",
}

const traitsSource = `export { default } from ${JSON.stringify(new URL("../traits/index.ts", import.meta.url).href)}\n`

function held(data: Json = {}): TraitMatch {
  return [true, data]
}

function memoryOf(stored: Record<string, Record<string, TraitMatch>>): TraitsMapMemory {
  return new Map(Object.entries(stored).map(([file, traits]) => [file, new Map(Object.entries(traits))]))
}

function git(root: string, args: readonly string[]): string {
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
  return result.stdout.trim()
}

function committed(t: TestContext, files: Record<string, string>): string {
  const root = writeProject(t, { ".bloup/traits/index.ts": traitsSource, ...files })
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

function change(root: string, file: string): void {
  addFile(root, file, "export const changed = 1\n")
}

function selected(root: string, stored: Record<string, Record<string, TraitMatch>>): SelectedAtom[] {
  return selectChangedAtoms({ root, base: "HEAD", memory: memoryOf(stored) }).map((atom) => ({
    path: atom.path,
    entry: atom.entry,
    test: atom.test,
    coverage: atom.coverage,
    files: atom.files,
  }))
}

function functionFiles(atom: string): Record<string, string> {
  return {
    [`${atom}/main.ts`]: "export function run(): string {\n  return \"ok\"\n}\n",
    [`${atom}/index.ts`]: "export { run } from \"./main.ts\"\n",
    [`${atom}/typing.ts`]: "export type Id = string\n",
    [`${atom}/unit.test.ts`]: "import { test } from \"node:test\"\ntest(\"ok\", () => {})\n",
    [`${atom}/internal/helper.ts`]: "export const help = 1\n",
    [`${atom}/int.test/pay.ts`]: "export const pay = 1\n",
    [`${atom}/types.d.ts`]: "export type Hidden = string\n",
    [`${atom}/_main.old.ts`]: "export const old = 1\n",
  }
}

function functionSources(atom: string): string[] {
  return [
    `${atom}/index.ts`,
    `${atom}/internal/helper.ts`,
    `${atom}/main.ts`,
    `${atom}/typing.ts`,
  ]
}

function functionHeld(atom: string): TraitMatch {
  return held({
    entry: `${atom}/main.ts`,
    files: ["main.ts"],
    folders: ["internal"],
    missing: [],
    unexpected: [],
    executionKind: "logic",
    bonds: [],
  })
}

function functionAtom(atom: string) {
  return {
    path: atom,
    entry: `${atom}/main.ts`,
    test: nodeUnit,
    coverage: true,
    files: functionSources(atom),
  }
}

test("a changed file selects the nearest folder atom and not the domain around it", (t) => {
  const domain = "src/domains/cart"
  const atom = `${domain}/choose`
  const root = committed(t, {
    ...functionFiles(atom),
    [`${domain}/index.ts`]: "export const cart = 1\n",
    [`${domain}/int.test.ts`]: "import { test } from \"node:test\"\ntest(\"cart\", () => {})\n",
  })
  change(root, `${atom}/internal/helper.ts`)
  assert.deepEqual(selected(root, {
    [domain]: { domain: held({ atoms: [atom], files: ["index.ts"], folders: ["choose"], missing: [], unexpected: [], bonds: [] }) },
    [atom]: { function: functionHeld(atom) },
  }), [functionAtom(atom)])
})

test("two changed files in one atom select that atom once", (t) => {
  const atom = "src/choose"
  const root = committed(t, functionFiles(atom))
  change(root, `${atom}/main.ts`)
  change(root, `${atom}/typing.ts`)
  assert.deepEqual(selected(root, { [atom]: { function: functionHeld(atom) } }), [functionAtom(atom)])
})

test("a types file selects itself with coverage false", (t) => {
  const file = "src/user.type.ts"
  const root = committed(t, {
    [file]: "export type User = { id: string }\n",
    "src/neighbor.ts": "export const neighbor = 1\n",
  })
  change(root, file)
  assert.deepEqual(selected(root, {
    [file]: { types: held({ executionKind: "none", bonds: [] }) },
  }), [{
    path: file,
    entry: file,
    test: undefined,
    coverage: false,
    files: [file],
  }])
})

test("a constants file selects itself with coverage false", (t) => {
  const file = "src/limit.const.ts"
  const root = committed(t, {
    [file]: "export const limit = 1\n",
    "src/neighbor.ts": "export const neighbor = 1\n",
  })
  change(root, file)
  assert.deepEqual(selected(root, {
    [file]: { constants: held({ executionKind: "data", bonds: [] }) },
  }), [{
    path: file,
    entry: file,
    test: undefined,
    coverage: false,
    files: [file],
  }])
})

test("a types file inside a folder atom still selects itself with coverage false", (t) => {
  const atom = "src/domains/cart/choose"
  const file = `${atom}/internal/user.type.ts`
  const root = committed(t, { ...functionFiles(atom), [file]: "export type User = { id: string }\n" })
  change(root, file)
  const fileAtom = selected(root, {
    [atom]: { function: functionHeld(atom) },
    [file]: { types: held({ executionKind: "none", bonds: [] }) },
  }).find((item) => item.path === file)
  assert.deepEqual(fileAtom, {
    path: file,
    entry: file,
    test: undefined,
    coverage: false,
    files: [file],
  })
})

test("a custom registered logic trait atom is selected with coverage", (t) => {
  const atom = "src/widget"
  const root = committed(t, {
    [`${atom}/entry.ts`]: "export const widget = 1\n",
    [`${atom}/index.ts`]: "export const index = 1\n",
    [`${atom}/unit.test.ts`]: "import { test } from \"node:test\"\ntest(\"widget\", () => {})\n",
  })
  change(root, `${atom}/entry.ts`)
  const customTrait = {
    name: "custom-widget",
    target: "folder" as const,
    test: nodeUnit,
    coverage: true,
    check: () => [true, {}] as [true, Json],
  }
  const memory = memoryOf({
    [atom]: {
      "custom-widget": held({ entry: `${atom}/entry.ts`, files: ["entry.ts"], executionKind: "logic", bonds: [] }),
    },
  })
  assert.deepEqual(selectChangedAtoms({ root, base: "main", memory, traits: [customTrait] }), [{
    path: atom,
    entry: `${atom}/entry.ts`,
    test: nodeUnit,
    coverage: true,
    files: [`${atom}/entry.ts`, `${atom}/index.ts`],
  }])
})

test("an ignored file outside a folder atom selects nothing", (t) => {
  const root = committed(t, {
    "notes.md": "notes\n",
    "src/loose.ts": "export const loose = 1\n",
  })
  change(root, "notes.md")
  change(root, "src/loose.ts")
  assert.deepEqual(selected(root, {
    "notes.md": { __ignored__: [false, { bloupignored: true }, ["this file is in .gitignore"]] },
    "src/loose.ts": { __ignored__: held({ parentAtomFolder: "src" }) },
  }), [])
})

test("a direct file ignored for its parent atom selects that atom", (t) => {
  const atom = "src/choose"
  const root = committed(t, functionFiles(atom))
  change(root, `${atom}/main.ts`)
  const stored: Record<string, Record<string, TraitMatch>> = { [atom]: { function: functionHeld(atom) } }
  for (const name of ["main.ts", "index.ts", "typing.ts", "unit.test.ts"]) {
    stored[`${atom}/${name}`] = { __ignored__: held({ parentAtomFolder: atom }) }
  }
  assert.deepEqual(selected(root, stored), [functionAtom(atom)])
})

test("an untracked file selects its atom", (t) => {
  const atom = "src/new"
  const root = committed(t, { "README.md": "base\n" })
  addFile(root, `${atom}/main.ts`, "export function run(): string {\n  return \"ok\"\n}\n")
  addFile(root, `${atom}/index.ts`, "export { run } from \"./main.ts\"\n")
  addFile(root, `${atom}/typing.ts`, "export type Id = string\n")
  addFile(root, `${atom}/internal/helper.ts`, "export const help = 1\n")
  addFile(root, `${atom}/unit.test.ts`, "import { test } from \"node:test\"\ntest(\"ok\", () => {})\n")
  assert.deepEqual(selected(root, { [atom]: { function: functionHeld(atom) } }), [functionAtom(atom)])
})

test("a gitignored untracked file selects nothing", (t) => {
  const atom = "src/hidden"
  const root = committed(t, { ".gitignore": "secret.ts\n", "README.md": "base\n" })
  addFile(root, `${atom}/secret.ts`, "export const secret = 1\n")
  assert.deepEqual(selected(root, { [atom]: { function: functionHeld(atom) } }), [])
})

test("a folder trait that does not hold selects nothing", (t) => {
  const atom = "src/orphan"
  const root = committed(t, { [`${atom}/main.ts`]: "export const orphan = 1\n" })
  change(root, `${atom}/main.ts`)
  assert.deepEqual(selected(root, {
    [atom]: { domain: [false, { missing: ["index.ts"], unexpected: ["main.ts"] }, ["missing index.ts"]] },
  }), [])
})

test("selected atoms are sorted by path", (t) => {
  const later = "src/z-atom"
  const earlier = "src/a-atom"
  const root = committed(t, {
    [`${later}/main.ts`]: "export const later = 1\n",
    [`${earlier}/main.ts`]: "export const earlier = 1\n",
  })
  change(root, `${later}/main.ts`)
  change(root, `${earlier}/main.ts`)
  const atoms = selected(root, {
    [later]: { function: functionHeld(later) },
    [earlier]: { function: functionHeld(earlier) },
  })
  assert.deepEqual(atoms.map((atom) => atom.path), [earlier, later])
  assert.deepEqual(atoms.map((atom) => atom.files), [[`${earlier}/main.ts`], [`${later}/main.ts`]])
})

test("a clean worktree selects nothing", (t) => {
  const atom = "src/choose"
  const root = committed(t, functionFiles(atom))
  assert.deepEqual(selected(root, { [atom]: { function: functionHeld(atom) } }), [])
})
