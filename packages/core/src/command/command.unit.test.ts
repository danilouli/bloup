import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { writeFileSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { writeProject } from "../testing/writeProject.ts"

const cli = fileURLToPath(new URL("../cli.ts", import.meta.url))

function bloup(root: string, ...args: string[]) {
  const result = spawnSync(process.execPath, ["--experimental-strip-types", cli, ...args], { cwd: root, encoding: "utf8" })
  return { code: result.status, out: result.stdout }
}

const traitsIndex = `
export default [
  { name: "pure", target: "file", check: ({ content }) => content[0].text.includes("Date.now") ? [false, {}, ["uses Date.now"]] : [true, {}] },
  { name: "domain", target: "folder", check: ({ content }) => content.some((entry) => entry.path.path.endsWith("/index.ts")) ? [true, {}] : [false, {}, ["no index.ts"]] },
]
`

const srcScope = `
export default {
  traits: ["pure"],
  check: ({ paths, getTraits }) => {
    const problems = paths.filter((entry) => getTraits(entry.path).get("domain")?.[0] === true).map((entry) => \`domain is not allowed in \${entry.path}\`)
    return problems.length === 0 ? [true] : [false, problems]
  },
}
`

test("bloup check reports every scope, repeats failures, and exits 1 until they are fixed", (t) => {
  const root = writeProject(t, {
    ".gitignore": ".bloup/.cache/\n",
    ".bloup/traits/index.ts": traitsIndex,
    "bloup.scope.ts": "export default { root: true, traits: [\"pure\", \"domain\"] }\n",
    "src/bloup.scope.ts": srcScope,
    "src/cart/index.ts": "export {}\n",
    "src/ui/bloup.scope.ts": "export default { traits: [\"pure\"] }\n",
    "src/ui/time.ts": "export const now = Date.now()\n",
  })

  const failing = bloup(root, "check")
  assert.equal(failing.code, 1)
  assert.deepEqual(failing.out.trimEnd().split("\n"), [
    "Traits checked. Cache written to .bloup/.cache/traits.json.",
    "scope (root): success",
    "scope src: failure",
    'trait "domain" is outside this scope at src/cart',
    "domain is not allowed in src/cart",
    "scope src/ui: success",
    "",
    "-------",
    "SCOPES VALIDATION FAILED",
    "scope src: failure",
    'trait "domain" is outside this scope at src/cart',
    "domain is not allowed in src/cart",
  ])

  writeFileSync(path.join(root, "src/bloup.scope.ts"), "export default { traits: [\"pure\", \"domain\"] }\n")
  const traitsOnly = bloup(root, "check", "traits")
  assert.deepEqual([traitsOnly.code, traitsOnly.out], [0, "Traits checked. Cache written to .bloup/.cache/traits.json.\n"])
  const scopesOnly = bloup(root, "check", "scopes")
  assert.deepEqual([scopesOnly.code, scopesOnly.out], [0, "scope (root): success\nscope src: success\nscope src/ui: success\n"])
})
