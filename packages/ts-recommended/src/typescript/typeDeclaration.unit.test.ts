import assert from "node:assert/strict"
import path from "node:path"
import { test, type TestContext } from "node:test"
import ts from "typescript"
import { writeProject } from "../testing/writeProject.ts"
import { typeDeclarationPath, typeDisplayName } from "./typeDeclaration.ts"

const typing = "packages/core/domain/src/domains/rounds/typing.ts"
const main = "main.ts"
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

function openFixture(t: TestContext) {
  const root = writeProject(t, {
    "tsconfig.json": tsconfig,
    [typing]: [
      "export interface Rounds { castVote(roundId: string): void }",
      "export class Box { open(): void {} }",
      "export type Count = number",
      "",
    ].join("\n"),
    [main]: [
      `import type { Rounds, Box, Count } from "./${typing}"`,
      "export function make(rounds: Rounds, box: Box, count: Count): void {}",
      "",
    ].join("\n"),
  })
  const configPath = ts.findConfigFile(root, ts.sys.fileExists, "tsconfig.json")
  assert.ok(configPath)
  const read = ts.readConfigFile(configPath, ts.sys.readFile)
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, path.dirname(configPath))
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options })
  return { root, program, checker: program.getTypeChecker() }
}

function parameterType(program: ts.Program, checker: ts.TypeChecker, root: string, name: string): ts.Type {
  const source = program.getSourceFile(path.join(root, main))
  assert.ok(source)
  let found: ts.Type | undefined
  const visit = (node: ts.Node): void => {
    if (found === undefined && ts.isParameter(node) && ts.isIdentifier(node.name) && node.name.text === name) {
      found = checker.getTypeAtLocation(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  assert.ok(found)
  return found
}

test("an interface or class declaration path is the project-relative file", (t) => {
  const { root, program, checker } = openFixture(t)
  assert.equal(typeDeclarationPath(root, parameterType(program, checker, root, "rounds"), checker), typing)
  assert.equal(typeDeclarationPath(root, parameterType(program, checker, root, "box"), checker), typing)
})

test("a primitive alias has no declaration file", (t) => {
  const { root, program, checker } = openFixture(t)
  assert.equal(typeDeclarationPath(root, parameterType(program, checker, root, "count"), checker), null)
})

test("typeDisplayName returns the type's display name", (t) => {
  const { root, program, checker } = openFixture(t)
  assert.equal(typeDisplayName(checker, parameterType(program, checker, root, "rounds")), "Rounds")
  assert.equal(typeDisplayName(checker, parameterType(program, checker, root, "count")), "number")
})
