import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import {
  isObjectOrFunctionType,
  typesMutuallyAssignable,
} from "../typesMutuallyAssignable/index.ts"
import {
  hasExportModifier,
  listChildDirs,
  listTsFiles,
  sourceOf,
  toPosixRelative,
  workspaceTypeProgram,
  type WorkspaceTypeProgram,
} from "../workspaceTypeProgram/index.ts"

type ExportedType = {
  name: string
  file: string
  packageName: string
  type: ts.Type
}

function packageNameOf(pkgDir: string): string {
  const manifest = path.join(pkgDir, "package.json")
  if (!existsSync(manifest)) return path.basename(pkgDir)
  const parsed = JSON.parse(readFileSync(manifest, "utf8")) as { name?: string }
  return parsed.name ?? path.basename(pkgDir)
}

function exportedTypeAliases(source: ts.SourceFile): ts.TypeAliasDeclaration[] {
  return source.statements.filter((stmt): stmt is ts.TypeAliasDeclaration =>
    ts.isTypeAliasDeclaration(stmt) && hasExportModifier(stmt.modifiers))
}

function collectPackageTypes(
  root: string,
  loaded: WorkspaceTypeProgram,
  packageDir: string,
): ExportedType[] {
  const absolutePkg = path.join(root, packageDir)
  const srcDir = path.join(absolutePkg, "src")
  if (path.basename(srcDir) !== "src") return []
  const packageName = packageNameOf(absolutePkg)
  return listTsFiles(srcDir).flatMap((absolute) => {
    const located = sourceOf(loaded, root, absolute)
    if (located === null) return []
    return exportedTypeAliases(located.source).map((alias) => ({
      name: alias.name.text,
      file: located.file,
      packageName,
      type: loaded.checker.getTypeAtLocation(alias.name),
    }))
  })
}

function collectFamilyTypes(
  root: string,
  loaded: WorkspaceTypeProgram,
  familyDir: string,
): ExportedType[] {
  return listChildDirs(path.join(root, familyDir)).flatMap((pkg) =>
    collectPackageTypes(root, loaded, toPosixRelative(root, pkg)))
}

function duplicateProblem(domain: ExportedType, other: ExportedType): string {
  return `${domain.file}: ${domain.name} has the shape of ${other.packageName}:${other.name}; a technical contract lives in its driver`
}

function firstDuplicate(
  checker: ts.TypeChecker,
  domain: ExportedType,
  technical: readonly ExportedType[],
): string | null {
  const match = technical.find((other) => typesMutuallyAssignable(checker, domain.type, other.type))
  return match === undefined ? null : duplicateProblem(domain, match)
}

export function domainDuplicatesDriverProblems(root: string): string[] {
  const domainDir = path.join(root, "packages", "core", "domain")
  if (!existsSync(domainDir)) return []
  const loaded = workspaceTypeProgram(root)
  if (loaded === null) return []
  const domainPackage = toPosixRelative(root, domainDir)
  const domainTypes = collectPackageTypes(root, loaded, domainPackage)
    .filter((entry) => isObjectOrFunctionType(entry.type))
  const technical = [
    ...collectFamilyTypes(root, loaded, path.join("packages", "drivers")),
    ...collectFamilyTypes(root, loaded, path.join("packages", "connectors")),
  ].filter((entry) => isObjectOrFunctionType(entry.type))
  return domainTypes.flatMap((domain) => {
    const problem = firstDuplicate(loaded.checker, domain, technical)
    return problem === null ? [] : [problem]
  })
}
