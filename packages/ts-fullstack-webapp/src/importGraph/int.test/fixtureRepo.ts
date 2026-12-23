import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

function write(root: string, relative: string, text: string): void {
  const absolute = path.join(root, relative)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, text)
}

const pkg = (name: string) => JSON.stringify({ name, type: "module", exports: { ".": "./src/index.ts" } })

/** Fixture: capability → connector → driver, and capability → reached extension. */
export function fixtureRepo(t: import("node:test").TestContext): string {
  const root = mkdtempSync(path.join(tmpdir(), "bloup-import-graph-int-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  write(root, "package.json", JSON.stringify({
    workspaces: [
      "packages/core/extensions",
      "packages/drivers/*",
      "packages/connectors/*",
      "packages/capabilities/*",
      "packages/libs/*",
    ],
  }))
  const files: Record<string, string> = {
    "packages/core/extensions/package.json": pkg("@bloup/core-extensions"),
    "packages/core/extensions/src/index.ts": [
      "export { trim } from \"./domains/ext/trim/index.ts\"",
      "export { idle } from \"./domains/ext/idle/index.ts\"",
      "",
    ].join("\n"),
    "packages/core/extensions/src/domains/ext/trim/index.ts": "export { trim } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/trim/main.ts": "export function trim(value: string): string { return value.trim() }\n",
    "packages/core/extensions/src/domains/ext/idle/index.ts": "export { idle } from \"./main.ts\"\n",
    "packages/core/extensions/src/domains/ext/idle/main.ts": "export function idle(): boolean { return true }\n",
    "packages/drivers/http/package.json": pkg("@bloup/driver-http"),
    "packages/drivers/http/src/index.ts": "export { request } from \"./domains/http/request/index.ts\"\n",
    "packages/drivers/http/src/domains/http/request/index.ts": "export { request } from \"./main.ts\"\n",
    "packages/drivers/http/src/domains/http/request/main.ts": [
      "import { trim } from \"@bloup/core-extensions\"",
      "export function request(path: string): string { return trim(path) }",
      "",
    ].join("\n"),
    "packages/connectors/db/package.json": pkg("@bloup/connector-db"),
    "packages/connectors/db/src/index.ts": "export { client } from \"./domains/db/client/index.ts\"\n",
    "packages/connectors/db/src/domains/db/client/index.ts": "export { client } from \"./main.ts\"\n",
    "packages/connectors/db/src/domains/db/client/main.ts": [
      "import { request } from \"@bloup/driver-http\"",
      "export function client(): string { return request(\"/db\") }",
      "",
    ].join("\n"),
    "packages/capabilities/cloud/package.json": pkg("@bloup/cloud"),
    "packages/capabilities/cloud/src/index.ts": "export { putObject } from \"./domains/cloud/putObject/index.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/index.ts": "export { putObject } from \"./main.ts\"\n",
    "packages/capabilities/cloud/src/domains/cloud/putObject/main.ts": [
      "import { client } from \"@bloup/connector-db\"",
      "import { trim } from \"@bloup/core-extensions\"",
      "export function putObject(key: string): string { return trim(client() + key) }",
      "",
    ].join("\n"),
    "packages/libs/store/package.json": pkg("@bloup/store"),
    "packages/libs/store/src/index.ts": "export { open } from \"./domains/store/open/index.ts\"\n",
    "packages/libs/store/src/domains/store/open/index.ts": "export { open } from \"./main.ts\"\n",
    "packages/libs/store/src/domains/store/open/main.ts": "export function open(): string { return \"open\" }\n",
  }
  for (const [relative, text] of Object.entries(files)) write(root, relative, text)
  return root
}

export const trimAtom = "packages/core/extensions/src/domains/ext/trim/main.ts"
export const idleAtom = "packages/core/extensions/src/domains/ext/idle/main.ts"
