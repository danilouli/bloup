import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import type { ContentEntry } from "@bloupdev/core"
import { writeProject } from "../testing/writeProject.ts"
import { portCallBond } from "./bondId.ts"
import { portBonds } from "./portBonds.ts"
import type { Bond } from "./typing.ts"

const atom = "packages/app/src/domains/usage"
const mainFile = `${atom}/main.ts`
const portFile = "packages/core/domain/src/domains/rounds/typing.ts"
const portSource = "export interface Rounds {\n  castVote(roundId: string): void\n}\n"
const portImport = 'import type { Rounds } from "../../../../core/domain/src/domains/rounds/typing.ts"\n'
const tsconfig = JSON.stringify({
  compilerOptions: {
    strict: true,
    target: "ESNext",
    module: "ESNext",
    moduleResolution: "Bundler",
    noEmit: true,
    skipLibCheck: true,
  },
  include: ["**/*.ts"],
})

function source(file: string, text: string): ContentEntry {
  return { path: { path: file, type: "file" }, text }
}

function project(t: TestContext, files: Record<string, string>): string {
  return writeProject(t, { "tsconfig.json": tsconfig, ...files })
}

function usage(body: string): string {
  return `${portImport}export function make(rounds: Rounds): void {\n${body}}\n`
}

function bondsOf(
  root: string,
  text: string,
  file = mainFile,
  extra: ContentEntry[] = [],
  portFolders?: readonly string[],
): Bond[] {
  return portBonds({
    root,
    atom,
    content: [source(file, text), ...extra],
    ...(portFolders === undefined ? {} : { portFolders }),
  })
}

test("rounds.castVote() records one port-call bond at the call span", (t) => {
  const call = 'rounds.castVote("a")'
  const text = usage(`  ${call}\n`)
  const root = project(t, { [portFile]: portSource, [mainFile]: text })
  const bonds = bondsOf(root, text, mainFile, [{ path: { path: `${atom}/internal`, type: "folder" } }])
  const start = text.indexOf(call)
  const at = { file: mainFile, start, end: start + call.length }
  assert.equal(bonds.length, 1)
  const bond = bonds[0]
  assert.equal(bond?.kind, "port-call")
  assert.equal(bond?.from, atom)
  assert.equal(bond?.to, portFile)
  assert.deepEqual(bond?.metadata, { member: "castVote" })
  assert.deepEqual(bond?.at, at)
  assert.equal(bond?.id, portCallBond({ from: atom, to: portFile, member: "castVote", at }).id)
  assert.deepEqual(bondsOf(root, text), bonds)
})

test("a destructured receiver records the port-call bond", (t) => {
  const call = 'rounds.castVote("a")'
  const text = `${portImport}export function make({ rounds }: { rounds: Rounds }): void {\n  ${call}\n}\n`
  const root = project(t, { [portFile]: portSource, [mainFile]: text })
  const bonds = bondsOf(root, text)
  assert.equal(bonds.length, 1)
  assert.equal(bonds[0]?.kind, "port-call")
  assert.equal(bonds[0]?.from, atom)
  assert.equal(bonds[0]?.to, portFile)
  assert.deepEqual(bonds[0]?.metadata, { member: "castVote" })
  assert.equal(bonds[0]?.at.start, text.indexOf(call))
  assert.equal(bonds[0]?.at.end, text.indexOf(call) + call.length)
})

test("a local object method is not a port-call bond", (t) => {
  const text = "const local = {\n  castVote(_roundId: string): void {},\n}\nlocal.castVote(\"a\")\n"
  const root = project(t, { [mainFile]: text })
  assert.deepEqual(bondsOf(root, text), [])
})

test("a call declared outside the port folders is not a bond unless those folders are selected", (t) => {
  const driver = "packages/drivers/votes/typing.ts"
  const text = [
    'import type { DriverRounds } from "../../../../drivers/votes/typing.ts"',
    "export function make(rounds: DriverRounds): void {",
    '  rounds.castVote("a")',
    "}",
    "",
  ].join("\n")
  const root = project(t, {
    [driver]: "export interface DriverRounds {\n  castVote(roundId: string): void\n}\n",
    [mainFile]: text,
  })
  assert.deepEqual(bondsOf(root, text), [])
  const bonds = bondsOf(root, text, mainFile, [], ["packages/drivers"])
  assert.equal(bonds.length, 1)
  assert.equal(bonds[0]?.kind, "port-call")
  assert.equal(bonds[0]?.to, driver)
  assert.deepEqual(bonds[0]?.metadata, { member: "castVote" })
})

test("two call sites give two port-call bonds", (t) => {
  const first = 'rounds.castVote("a")'
  const second = 'rounds.castVote("b")'
  const text = usage(`  ${first}\n  ${second}\n`)
  const root = project(t, { [portFile]: portSource, [mainFile]: text })
  const bonds = bondsOf(root, text)
  assert.deepEqual(bonds.map((bond) => bond.at.start), [text.indexOf(first), text.indexOf(second)])
  assert.deepEqual(bonds.map((bond) => bond.metadata), [{ member: "castVote" }, { member: "castVote" }])
  assert.equal(bonds[0]?.to, portFile)
  assert.equal(bonds[1]?.to, portFile)
  assert.notEqual(bonds[0]?.id, bonds[1]?.id)
})

test("the same call site is recorded once", (t) => {
  const text = usage('  rounds.castVote("a")\n')
  const root = project(t, { [portFile]: portSource, [mainFile]: text })
  const entry = source(mainFile, text)
  assert.equal(portBonds({ root, atom, content: [entry, entry] }).length, 1)
})

test("a project without tsconfig.json yields no bonds", (t) => {
  const text = usage('  rounds.castVote("a")\n')
  const root = writeProject(t, { [portFile]: portSource, [mainFile]: text })
  assert.deepEqual(bondsOf(root, text), [])
})

test("a direct test file gives no port-call bond", (t) => {
  const testFile = `${atom}/unit.test.ts`
  const text = usage('  rounds.castVote("a")\n')
  const root = project(t, { [portFile]: portSource, [testFile]: text })
  assert.deepEqual(bondsOf(root, text, testFile), [])
})

test("the program cache is per root and is not rebuilt when tsconfig disappears", (t) => {
  const text = usage('  rounds.castVote("a")\n')
  const root = project(t, { [portFile]: portSource, [mainFile]: text })
  assert.equal(bondsOf(root, text).length, 1)
  rmSync(path.join(root, "tsconfig.json"))
  assert.equal(bondsOf(root, text).length, 1)
  const local = "const local = { castVote(_id: string): void {} }\nlocal.castVote(\"a\")\n"
  const other = project(t, { [mainFile]: local })
  assert.deepEqual(bondsOf(other, local), [])
  assert.equal(bondsOf(root, text).length, 1)
})

test("bonds sort by declaration file, source file, and start", (t) => {
  const clockFile = "packages/core/extensions/src/domains/clock/typing.ts"
  const indexFile = `${atom}/index.ts`
  const mainCall = 'rounds.castVote("a")'
  const clockCall = "clock.now()"
  const indexCall = 'rounds.castVote("b")'
  const mainText = [
    'import type { Rounds } from "../../../../core/domain/src/domains/rounds/typing.ts"',
    'import type { Clock } from "../../../../core/extensions/src/domains/clock/typing.ts"',
    "export function make(rounds: Rounds, clock: Clock): void {",
    `  ${clockCall}`,
    `  ${mainCall}`,
    "}",
    "",
  ].join("\n")
  const indexText = `${portImport}export function again(rounds: Rounds): void {\n  ${indexCall}\n}\n`
  const root = project(t, {
    [portFile]: portSource,
    [clockFile]: "export interface Clock {\n  now(): number\n}\n",
    [mainFile]: mainText,
    [indexFile]: indexText,
  })
  const bonds = portBonds({ root, atom, content: [source(mainFile, mainText), source(indexFile, indexText)] })
  assert.deepEqual(
    bonds.map((bond) => ({
      to: bond.to,
      file: bond.at.file,
      start: bond.at.start,
      kind: bond.kind,
      member: bond.kind === "port-call" ? bond.metadata.member : "",
    })),
    [
      { to: portFile, file: indexFile, start: indexText.indexOf(indexCall), kind: "port-call", member: "castVote" },
      { to: portFile, file: mainFile, start: mainText.indexOf(mainCall), kind: "port-call", member: "castVote" },
      { to: clockFile, file: mainFile, start: mainText.indexOf(clockCall), kind: "port-call", member: "now" },
    ],
  )
})
