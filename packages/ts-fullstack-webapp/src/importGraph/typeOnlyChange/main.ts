import ts from "typescript"

function emitJavaScript(source: string): string {
  return ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ESNext,
      removeComments: true,
    },
  }).outputText
}

export function typeOnlyChange(before: string, after: string): boolean {
  return emitJavaScript(before) === emitJavaScript(after)
}
