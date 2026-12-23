import type ts from "typescript"

export type WorkspaceTypeProgram = {
  program: ts.Program
  checker: ts.TypeChecker
}
