import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import { writeProject } from "../testing/writeProject.ts"
import { runCheck } from "./runCheck.ts"

const project = {
  ".bloup/traits/index.ts": "export default [{ name: \"pure\", target: \"file\", check: () => [true, {}] }]\n",
  "bloup.scope.ts": "export default { root: true, traits: [\"pure\"] }\n",
  "src/a.ts": "",
}

async function check(t: TestContext, args: string[], files: Record<string, string> = project) {
  const root = writeProject(t, files)
  const lines: string[] = []
  const code = await runCheck({ root, args, log: (line) => lines.push(line) })
  return { root, code, lines }
}

test("check traits writes the cache, prints one line, and exits 0", async (t) => {
  const { root, code, lines } = await check(t, ["check", "traits"])
  assert.equal(code, 0)
  assert.deepEqual(lines, ["Traits checked. Cache written to .bloup/.cache/traits.json."])
  assert.equal(existsSync(path.join(root, ".bloup/.cache/traits.json")), true)
})

test("check scopes without a cache exits 1 before any scope", async (t) => {
  const { code, lines } = await check(t, ["check", "scopes"])
  assert.equal(code, 1)
  assert.deepEqual(lines, ["traits cache not found: run bloup check traits"])
})

test("check scopes reads the cache an earlier traits run wrote", async (t) => {
  const root = writeProject(t, project)
  await runCheck({ root, args: ["check", "traits"], log: () => {} })
  const lines: string[] = []
  assert.equal(await runCheck({ root, args: ["check", "scopes"], log: (line) => lines.push(line) }), 0)
  assert.deepEqual(lines, ["scope (root): success"])
})

test("check and check all run traits then scopes", async (t) => {
  for (const args of [["check"], ["check", "all"]]) {
    const { code, lines } = await check(t, args)
    assert.equal(code, 0)
    assert.deepEqual(lines, ["Traits checked. Cache written to .bloup/.cache/traits.json.", "scope (root): success"])
  }
})

test("an unknown command or mode prints the usage and exits 1", async (t) => {
  for (const args of [[], ["check", "everything"], ["lint"], ["check", "all", "extra"]]) {
    const { code, lines } = await check(t, args)
    assert.equal(code, 1, args.join(" "))
    assert.deepEqual(lines, ["usage: bloup check [traits|scopes|all]"])
  }
})

test("a load error or a cycle prints its message and exits 1", async (t) => {
  const missingRoot = await check(t, ["check"], { "src/a.ts": "" })
  assert.deepEqual([missingRoot.code, missingRoot.lines], [1, ["bloup.scope.ts: the root scope is missing"]])
  const cycle = await check(t, ["check"], {
    ...project,
    ".bloup/traits/index.ts": "export default [{ name: \"pure\", target: \"file\", check: async ({ path, checkTrait }) => { await checkTrait(\"pure\", path.path); return [true, {}] } }]\n",
  })
  assert.equal(cycle.code, 1)
  assert.match(cycle.lines.join("\n"), /^cycle: pure (\S+) → pure \1$/)
})
