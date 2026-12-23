import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import {
  callBond,
  callBonds,
  listenBond,
  portCallBond,
  renderBond,
  runIntegrationAtomsAndBonds,
  storeAccessBond,
  type Bond,
  type IntegrationAtom,
} from "../index.ts"

const nodeTest = {
  command: "node",
  args: ["--experimental-strip-types", "--test"],
  testFile: "int.test.ts",
}

const domain = "src/domains/demo"
const used = `${domain}/used`
const idle = `${domain}/idle`
const usedEntry = `${used}/main.ts`
const idleEntry = `${idle}/main.ts`

const idleSource = "export const idle = (): number => 2\n"
const usedBoth = [
  "import { idle } from \"../idle/main.ts\"",
  "export const used = (flag: boolean) =>",
  "  (value: number) => (flag ? idle() : value)",
  "",
].join("\n")
const usedOne = usedBoth

function callingTest(assertion: string): string {
  return [
    "import assert from \"node:assert/strict\"",
    "import { test } from \"node:test\"",
    "import { idle } from \"./idle/main.ts\"",
    "import { used } from \"./used/main.ts\"",
    "test(\"runs\", () => {",
    `  ${assertion}`,
    "  assert.equal(typeof idle, \"function\")",
    "})",
    "",
  ].join("\n")
}

function project(t: TestContext, usedSource: string, testSource: string): string {
  return writeProject(t, {
    "package.json": "{\"type\":\"module\"}\n",
    [usedEntry]: usedSource,
    [idleEntry]: idleSource,
    [`${domain}/int.test.ts`]: testSource,
  })
}

function ignoredBonds(bonds: Bond[]): Bond[] {
  const missed = { file: usedEntry, start: 9000, end: 9010 }
  return [
    ...bonds,
    renderBond({ from: used, to: `${domain}/aaa-child`, at: missed }),
    listenBond({ from: used, to: `${domain}/aaa-listen`, event: "go", at: missed }),
    storeAccessBond({ from: used, to: `${domain}/aaa-vue`, member: "count", at: { file: `${used}/main.vue`, start: 0, end: 4 } }),
  ]
}

function atoms(root: string, usedSource: string): IntegrationAtom[] {
  const bonds = callBonds({
    root,
    atom: used,
    content: [{ path: { path: usedEntry, type: "file" }, text: usedSource }],
  })
  assert.equal(bonds.length, 1)
  assert.equal(bonds[0]?.kind, "call")
  return [
    { path: used, entry: usedEntry, executionKind: "logic", bonds: ignoredBonds(bonds) },
    { path: idle, entry: idleEntry, executionKind: "logic", bonds: [] },
  ]
}

function run(root: string, usedSource: string) {
  return runIntegrationAtomsAndBonds({
    root,
    domain,
    test: nodeTest,
    atoms: atoms(root, usedSource),
    timeoutMs: 30000,
  })
}

test("a fixture that calls one of two atoms reports the idle atom and the unexercised bond", (t) => {
  const root = project(t, usedOne, callingTest("assert.equal(used(false)(1), 1)"))
  const bond = callBonds({
    root,
    atom: used,
    content: [{ path: { path: usedEntry, type: "file" }, text: usedOne }],
  })[0]
  assert.ok(bond)
  const result = run(root, usedOne)
  assert.deepEqual(result, {
    ok: false,
    problems: [
      `${domain}: atom ${idle} did not run`,
      `${domain}: bond ${bond.from} -> ${bond.to} at ${bond.at.file}:${bond.at.start} did not run`,
    ].sort(),
  })
})

test("a fixture where both atoms run passes, and render, listen, and vue bonds stay quiet", (t) => {
  const root = project(t, usedBoth, callingTest("assert.equal(used(true)(0), 2)"))
  assert.deepEqual(run(root, usedBoth), { ok: true, problems: [] })
})

test("a failing integration test is a failure and atoms are not judged", (t) => {
  const root = project(t, usedOne, "import { test } from \"node:test\"\ntest(\"boom\", () => { throw new Error(\"nope\") })\n")
  const result = runIntegrationAtomsAndBonds({
    root,
    domain,
    test: nodeTest,
    atoms: [{ path: idle, entry: idleEntry, executionKind: "logic", bonds: [] }],
    timeoutMs: 30000,
  })
  assert.deepEqual(result, { ok: false, problems: [`${domain}: integration test failed`] })
})

test("a schema atom is judged by its index module, and other none atoms stay on their entry", () => {
  const folder = `${domain}/candidate`
  const schema = `${folder}/schema.json`
  const index = `${folder}/index.ts`
  const marker = `${domain}/marker`
  const markerEntry = `${marker}/marker.const.ts`
  const judge = (atoms: IntegrationAtom[], ranges: (file: string) => { start: number; end: number; count: number }[]) =>
    runIntegrationAtomsAndBonds({
      root: ".",
      domain,
      test: nodeTest,
      timeoutMs: 1000,
      atoms,
      run: () => ({ ok: true, ranges }),
    })
  const schemaAtom: IntegrationAtom = { path: folder, entry: schema, executionKind: "none", bonds: [] }
  const covered = [{ start: 0, end: 8, count: 1 }]
  assert.deepEqual(judge([schemaAtom], (file) => file === index ? covered : []), { ok: true, problems: [] })
  assert.deepEqual(judge([schemaAtom], (file) => file === schema ? covered : []), {
    ok: false,
    problems: [`${domain}: atom ${folder} did not run`],
  })
  assert.deepEqual(judge(
    [{ path: marker, entry: markerEntry, executionKind: "none", bonds: [] }],
    (file) => file === index ? covered : [],
  ), {
    ok: false,
    problems: [`${domain}: atom ${marker} did not run`],
  })
})

test("call, port, and store misses are sorted, and render, listen, and vue bonds are ignored", () => {
  const entry = `${domain}/data.const.ts`
  const from = `${domain}/zeta`
  const hit = { file: entry, start: 0, end: 4 }
  const miss = { file: entry, start: 40, end: 48 }
  const result = runIntegrationAtomsAndBonds({
    root: ".",
    domain,
    test: nodeTest,
    timeoutMs: 1000,
    atoms: [{
      path: `${domain}/data`,
      entry,
      executionKind: "data",
      bonds: [
        callBond({ from, to: `${domain}/zeta-target`, at: miss }),
        portCallBond({ from, to: `${domain}/kept-port`, member: "save", at: hit }),
        portCallBond({ from, to: `${domain}/miss-port`, member: "drop", at: miss }),
        storeAccessBond({ from, to: `${domain}/alpha-store`, member: "count", at: miss }),
        renderBond({ from, to: `${domain}/aaa-child`, at: miss }),
        listenBond({ from, to: `${domain}/aaa-listen`, event: "go", at: miss }),
        storeAccessBond({ from, to: `${domain}/aaa-vue`, member: "count", at: { file: `${domain}/view.vue`, start: 0, end: 4 } }),
      ],
    }],
    run: () => ({ ok: true, ranges: () => [{ start: 0, end: 10, count: 1 }] }),
  })
  assert.deepEqual(result, {
    ok: false,
    problems: [
      `${domain}: bond ${from} -> ${domain}/alpha-store at ${entry}:40 did not run`,
      `${domain}: bond ${from} -> ${domain}/miss-port at ${entry}:40 did not run`,
      `${domain}: bond ${from} -> ${domain}/zeta-target at ${entry}:40 did not run`,
    ],
  })
})
