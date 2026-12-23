export type ImportGraph = {
  usedAtoms(importer: string): string[]
  sourceFiles(): readonly string[]
}

export type PackageInfo = {
  dir: string
  name: string
  exports: Record<string, string>
}

export type ValuePackageImport = {
  file: string
  packageName: string
  packageDir: string
}
