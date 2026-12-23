import path from "node:path"
import { pathToFileURL } from "node:url"
import type { LoadedScope, Path, Scope, TraitName } from "../contracts.ts"
import { ownerScope } from "./ownerScope.ts"

const scopeFileName = "bloup.scope.ts"
const rootScopeFile = scopeFileName

function scopePathOf(file: string): string {
  return file === rootScopeFile ? "" : file.slice(0, -`/${scopeFileName}`.length)
}

function scopeFilesOf(scanned: readonly Path[]): string[] {
  return scanned
    .filter((entry) => entry.type === "file" && (entry.path === rootScopeFile || entry.path.endsWith(`/${scopeFileName}`)))
    .map((entry) => entry.path)
    .sort((a, b) => (scopePathOf(a) < scopePathOf(b) ? -1 : 1))
}

function parentOf(scopePath: string): string {
  const slash = scopePath.lastIndexOf("/")
  return slash === -1 ? "" : scopePath.slice(0, slash)
}

async function evaluate(root: string, file: string, parent: Scope | undefined): Promise<Scope> {
  const module = (await import(pathToFileURL(path.join(root, file)).href)) as { default?: unknown }
  const exported = module.default
  const scope: unknown = typeof exported === "function" ? exported(parent) : exported
  if (scope === null || typeof scope !== "object" || Array.isArray(scope)) {
    throw new Error(`${file}: the default export must be a scope object or a function returning one`)
  }
  return scope as Scope
}

function checkRoot(file: string, scope: Scope): void {
  const isRootFile = file === rootScopeFile
  if (isRootFile && scope.root !== true) throw new Error(`${file}: the root scope must set root: true`)
  if (!isRootFile && scope.root === true) throw new Error(`${file}: only the root scope can set root: true`)
}

function checkTraitNames(file: string, scope: Scope, traitNames: ReadonlySet<TraitName>): void {
  for (const name of scope.traits ?? []) {
    if (!traitNames.has(name)) throw new Error(`${file}: unknown trait "${name}"`)
  }
}

export async function loadScopes(
  root: string,
  scanned: readonly Path[],
  traitNames: readonly TraitName[],
): Promise<LoadedScope[]> {
  const files = scopeFilesOf(scanned)
  if (files[0] !== rootScopeFile) throw new Error(`${rootScopeFile}: the root scope is missing`)
  const known = new Set(traitNames)
  const loaded: LoadedScope[] = []
  for (const file of files) {
    const scopePath = scopePathOf(file)
    const parentPath = ownerScope(loaded.map((entry) => entry.scopePath), parentOf(scopePath))
    const parent = file === rootScopeFile ? undefined : loaded.find((entry) => entry.scopePath === parentPath)?.scope
    const scope = await evaluate(root, file, parent)
    checkRoot(file, scope)
    checkTraitNames(file, scope, known)
    loaded.push({ scopePath, scope })
  }
  return loaded
}
