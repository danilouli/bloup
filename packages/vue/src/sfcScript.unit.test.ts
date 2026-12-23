import assert from "node:assert/strict"
import { existsSync, readdirSync } from "node:fs"
import path from "node:path"
import { test, type TestContext } from "node:test"
import ts from "typescript"
import { writeProject } from "./testing/writeProject.ts"
import { cachedScriptProgram, sfcScript } from "./sfcScript.ts"

const scriptConfig = JSON.stringify({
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

function afterTag(source: string, tag: string): number {
  const at = source.indexOf(tag)
  assert.notEqual(at, -1)
  return at + tag.length
}

function filesIn(dir: string): string[] {
  const found: string[] = []
  const walk = (current: string): void => {
    const entries = readdirSync(current, { withFileTypes: true })
      .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))
    for (const entry of entries) {
      const absolute = path.join(current, entry.name)
      if (entry.isDirectory()) walk(absolute)
      else found.push(path.relative(dir, absolute).split(path.sep).join("/"))
    }
  }
  walk(dir)
  return found
}

function project(t: TestContext, files: Record<string, string>): string {
  return writeProject(t, files)
}

test("script setup returns the block text, ts, and the offset of that text in the vue file", () => {
  const tag = "<script setup lang=\"ts\">"
  const source = `<template>\n  <p />\n</template>\n${tag}\nconst count = 1\n</script>\n`
  const offset = afterTag(source, tag)
  assert.deepEqual(sfcScript("pkg/main.vue", source), {
    text: source.slice(offset, source.indexOf("</script>")),
    lang: "ts",
    offset,
  })
})

test("a plain script is used when script setup is absent", () => {
  const tag = "<script lang=\"ts\">"
  const source = `<template><p /></template>\n${tag}\nconst count = 1\n</script>\n`
  const offset = afterTag(source, tag)
  assert.deepEqual(sfcScript("pkg/main.vue", source), {
    text: source.slice(offset, source.indexOf("</script>")),
    lang: "ts",
    offset,
  })
})

test("script setup is preferred when a plain script is also present", () => {
  const tag = "<script setup lang=\"tsx\">"
  const source = `<script lang="js">const ignored = 1</script>\n${tag}const chosen = 2</script>\n`
  const offset = afterTag(source, tag)
  assert.deepEqual(sfcScript("pkg/main.vue", source), {
    text: "const chosen = 2",
    lang: "tsx",
    offset,
  })
})

test("a component with no script returns undefined", () => {
  assert.equal(sfcScript("pkg/main.vue", "<template><div /></template>\n"), undefined)
})

test("a tsx script keeps the block text and reports tsx", () => {
  const tag = "<script setup lang=\"tsx\">"
  const source = `${tag}const view = <span />\n</script>\n`
  const offset = afterTag(source, tag)
  assert.deepEqual(sfcScript("pkg/main.vue", source), {
    text: "const view = <span />\n",
    lang: "tsx",
    offset,
  })
})

test("a jsx script keeps the block text and reports jsx", () => {
  const tag = "<script lang=\"jsx\">"
  const source = `${tag}const view = <span /></script>\n`
  const offset = afterTag(source, tag)
  assert.deepEqual(sfcScript("pkg/main.vue", source), {
    text: "const view = <span />",
    lang: "jsx",
    offset,
  })
})

test("a script with no language reports js", () => {
  const tag = "<script setup>"
  const source = `<template><p /></template>\n${tag}const count = 1</script>\n`
  const offset = afterTag(source, tag)
  assert.deepEqual(sfcScript("pkg/main.vue", source), {
    text: "const count = 1",
    lang: "js",
    offset,
  })
})

test("a script language outside ts, tsx, js, and jsx returns undefined", () => {
  assert.equal(sfcScript("pkg/main.vue", "<script setup lang=\"coffee\">\nconst n = 1\n</script>\n"), undefined)
  assert.equal(sfcScript("pkg/main.vue", "<script setup lang=\"TS\">const n = 1</script>\n"), undefined)
})

test("a component that fails to parse returns undefined even when a script block is present", () => {
  const source = "<script setup lang=\"ts\">const n = 1</script>\n<template><div></template>\n"
  assert.equal(sfcScript("pkg/main.vue", source), undefined)
})

test("a temp tsconfig resolves defineProps rounds.findNonterminal through the virtual macros and writes nothing", (t) => {
  const root = writeProject(t, {
    "tsconfig.json": scriptConfig,
    "src/domain/decisionRoundRepository.type.ts": [
      "export type DecisionRound = { id: string }",
      "export type DecisionRoundRepository = {",
      "  findNonterminal(): Promise<DecisionRound | null>",
      "}",
      "",
    ].join("\n"),
  })
  const tag = "<script setup lang=\"ts\">"
  const source = [
    tag,
    "import type { DecisionRoundRepository } from \"../domain/decisionRoundRepository.type.ts\"",
    "const props = defineProps<{ rounds: DecisionRoundRepository }>()",
    "props.rounds.findNonterminal",
    "</script>",
    "",
  ].join("\n")
  const file = "src/widget/main.vue"
  const read = sfcScript(file, source)
  if (read === undefined) assert.fail("expected the script setup block")
  const offset = afterTag(source, tag)
  assert.equal(read.lang, "ts")
  assert.equal(read.offset, offset)
  assert.equal(read.text, source.slice(offset, source.indexOf("</script>")))
  const opened = cachedScriptProgram(root, file, read)
  if (opened === undefined) assert.fail("expected a script program for the temp tsconfig")
  const again = cachedScriptProgram(root, file, read)
  assert.equal(again?.program, opened.program)
  assert.equal(opened.source.text, read.text)
  assert.equal(path.basename(opened.source.fileName), "main.vue.ts")
  assert.equal(path.basename(path.dirname(opened.source.fileName)), "widget")
  assert.deepEqual(virtualDiagnostics(opened.program, opened.source), [])
  const member = findNonterminal(opened.program, opened.source)
  assert.equal(member?.type, "() => Promise<DecisionRound | null>")
  assert.equal(member?.file.endsWith("src/domain/decisionRoundRepository.type.ts"), true)
  assert.equal(existsSync(path.join(root, ".bloup/vue-macros.d.ts")), false)
})

test("the script program is cached by root, virtual path, and script text, not by offset", (t) => {
  const files = {
    "tsconfig.json": scriptConfig,
    "packages/app/src/domains/ready/main.ts": "export const ready = 1\n",
  }
  const root = project(t, files)
  const other = project(t, files)
  const file = "packages/app/src/domains/widget/main.vue"
  const text = "export const value = 1\n"
  const before = filesIn(root)
  const first = cachedScriptProgram(root, file, { text, lang: "ts", offset: 0 })
  const same = cachedScriptProgram(root, file, { text, lang: "ts", offset: 48 })
  const changed = cachedScriptProgram(root, file, { text: "export const value = 2\n", lang: "ts", offset: 0 })
  const otherFile = cachedScriptProgram(root, "packages/app/src/domains/widget/other.vue", { text, lang: "ts", offset: 0 })
  const otherRoot = cachedScriptProgram(other, file, { text, lang: "ts", offset: 0 })
  if (first === undefined || same === undefined || changed === undefined || otherFile === undefined || otherRoot === undefined) {
    assert.fail("expected a script program")
  }
  assert.equal(same.program, first.program)
  assert.notEqual(changed.program, first.program)
  assert.notEqual(otherFile.program, first.program)
  assert.notEqual(otherRoot.program, first.program)
  assert.equal(first.source.text, text)
  assert.equal(path.basename(first.source.fileName), "main.vue.ts")
  assert.equal(path.basename(path.dirname(first.source.fileName)), "widget")
  assert.deepEqual(filesIn(root), before)
})

test("a project without tsconfig.json has no script program and nothing is written", (t) => {
  const root = project(t, { "readme.txt": "ok\n" })
  const before = filesIn(root)
  assert.equal(cachedScriptProgram(root, "main.vue", { text: "const n = 1\n", lang: "ts", offset: 0 }), undefined)
  assert.deepEqual(filesIn(root), before)
})

function virtualDiagnostics(program: ts.Program, source: ts.SourceFile): string[] {
  return [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)]
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))
}

function findNonterminal(program: ts.Program, source: ts.SourceFile): { file: string; type: string } | undefined {
  const checker = program.getTypeChecker()
  let found: { file: string; type: string } | undefined
  const visit = (node: ts.Node): void => {
    if (found === undefined && ts.isPropertyAccessExpression(node) && node.name.text === "findNonterminal") {
      const symbol = checker.getSymbolAtLocation(node.name)
      const declaration = symbol?.declarations?.[0]
      if (symbol !== undefined && declaration !== undefined) {
        found = {
          file: declaration.getSourceFile().fileName.split(path.sep).join("/"),
          type: checker.typeToString(checker.getTypeOfSymbolAtLocation(symbol, node.name)),
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}
