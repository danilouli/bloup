import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import type { Path } from "@bloupdev/core"
import { writeProject } from "../testing/writeProject.ts"
import { vueBondVisibility } from "./vueBondVisibility.ts"

const loginPage = "packages/apps/web/app/pages/login.vue"
const storeFile = "packages/app/src/domains/store/main.ts"
const consumerFile = "packages/app/src/domains/consumer/main.ts"
const widgetVue = "packages/app/src/domains/widget/main.vue"
const widgetStore = "packages/app/src/domains/widget/store.ts"

const storeSource = `export function useCart() {
  return { total: 1, add(value: number) { return value } }
}
export function storeToRefs<T>(store: T): T {
  return store
}
`

const loginSource = `<script setup lang="ts">
const apiBase = ""
const loginHref = \`\${apiBase}/auth/github\`
</script>
<template>
  <main>
    <p><a :href="loginHref">Continue</a></p>
    <p><NuxtLink to="/">Back</NuxtLink></p>
  </main>
</template>
`

const globalRegistration = (file: string) => `${file}: components must be imported explicitly, not registered globally`
const rendered = (file: string, tag: string) => `${file}: ${tag} is rendered but not imported`
const passedStore = (file: string, useName: string) => `${file}: the store from ${useName} must not be passed to another atom`
const dynamicKey = (file: string) => `${file}: dynamic store keys are refused`

function project(t: TestContext, files: Record<string, string>): string {
  return writeProject(t, {
    "package.json": JSON.stringify({ private: true, type: "module" }),
    "tsconfig.json": JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "Bundler",
        strict: true,
        noEmit: true,
        skipLibCheck: true,
      },
      include: ["packages/**/*.ts"],
    }),
    ...files,
  })
}

function pathsOf(files: Record<string, string>): Path[] {
  return [
    { path: "packages", type: "folder" },
    ...Object.keys(files).filter((file) => !file.endsWith("/")).map((file): Path => ({ path: file, type: "file" })),
  ]
}

async function checkProject(t: TestContext, files: Record<string, string>, options?: Parameters<typeof vueBondVisibility>[0]) {
  const root = project(t, files)
  return vueBondVisibility(options)({ root, scopePath: "", paths: pathsOf(files), getTraits: () => new Map() })
}

function vueFile(script: string, template: string): string {
  return `<script setup lang="ts">\n${script}</script>\n<template>\n${template}</template>\n`
}

test("app.component in .ts and .vue reports one sorted line per file", async (t) => {
  const vue = "packages/apps/web/app/a-register.vue"
  const ts = "packages/apps/web/app/z-boot.ts"
  const files = {
    [ts]: 'app.component("Widget", {})\n',
    [vue]: vueFile('app.component("Widget", {})\n', "  <p />\n"),
  }
  assert.deepEqual(await checkProject(t, files), [false, [globalRegistration(vue), globalRegistration(ts)]])
})

test("unimported PascalCase tags report unless allowed", async (t) => {
  assert.deepEqual(await checkProject(t, { [loginPage]: loginSource }), [false, [rendered(loginPage, "NuxtLink")]])
  assert.deepEqual(await checkProject(t, { [loginPage]: loginSource }, { allowedComponents: ["NuxtLink"] }), [true])
})

test("passing a Pinia store or indexing it dynamically is reported", async (t) => {
  const files = {
    [storeFile]: storeSource,
    [consumerFile]: [
      'import { storeToRefs, useCart } from "../store/main.ts"',
      "function other(value: unknown): unknown { return value }",
      "const store = useCart()",
      "other(store)",
      'const key = "total"',
      "store[key]",
      "const refs = storeToRefs(useCart())",
      "other(refs)",
    ].join("\n"),
  }
  assert.deepEqual(await checkProject(t, files), [
    false,
    [dynamicKey(consumerFile), passedStore(consumerFile, "useCart")],
  ])
})

test("vue script setup dynamic store key is reported", async (t) => {
  const source = vueFile(
    'import { useCart } from "./store.ts"\nconst store = useCart()\nconst key = "total"\nstore[key]\n',
    "  <p />\n",
  )
  assert.deepEqual(await checkProject(t, { [widgetStore]: storeSource, [widgetVue]: source }), [false, [dynamicKey(widgetVue)]])
})
