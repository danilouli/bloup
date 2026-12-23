import { execFileSync } from "node:child_process"

const DEP_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"] as const

export type GitRunner = (args: readonly string[]) => string
export type FetchLike = (input: string | URL | Request) => Promise<Response>

export type NpmDeclaredDependency = {
  name: string
  version: string
  location: string
}

type PackageManifest = Partial<Record<(typeof DEP_FIELDS)[number], Record<string, string>>>
type LockFile = { packages?: Record<string, { version?: string }> }

function defaultGit(args: readonly string[]): string {
  return execFileSync("git", [...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
}

function show(ref: string, filePath: string, git: GitRunner): string | null {
  try {
    return git(["show", `${ref}:${filePath}`])
  } catch {
    return null
  }
}

function packageJsonPaths(ref: string, git: GitRunner): string[] {
  return git(["ls-tree", "-r", "--name-only", ref])
    .split("\n")
    .filter((filePath) => filePath.endsWith("package.json") && !filePath.includes("node_modules/"))
}

export function npmManifestDependencies(ref: string, git: GitRunner = defaultGit): NpmDeclaredDependency[] {
  return packageJsonPaths(ref, git).flatMap((filePath) => {
    const raw = show(ref, filePath, git)
    if (raw === null) return []
    const pkg = JSON.parse(raw) as PackageManifest
    return DEP_FIELDS.flatMap((field) =>
      Object.entries(pkg[field] ?? {}).map(([name, version]) => ({ name, version, location: filePath })),
    )
  })
}

export function npmLockDependencies(ref: string, git: GitRunner = defaultGit): NpmDeclaredDependency[] {
  const raw = show(ref, "package-lock.json", git)
  if (raw === null) return []
  return Object.entries((JSON.parse(raw) as LockFile).packages ?? {}).flatMap(([key, entry]) => {
    const name = key.split("node_modules/").at(-1)
    return name && entry.version ? [{ name, version: entry.version, location: "package-lock.json" }] : []
  })
}

export function firstPublishedMsFromNpm(time: Record<string, string>): number {
  const stamps = Object.entries(time)
    .filter(([key]) => key !== "created" && key !== "modified")
    .map(([, value]) => Date.parse(value))
    .filter((value) => !Number.isNaN(value))
  if (stamps.length > 0) return Math.min(...stamps)
  return Date.parse(time.created ?? "")
}

function registryName(name: string): string {
  return name.startsWith("@") ? name.replace("/", "%2f") : name
}

export function createNpmPackageAdapter(options?: {
  git?: GitRunner
  fetch?: FetchLike
  localScopes?: readonly string[]
  includeLockfile?: boolean
}) {
  const git = options?.git ?? defaultGit
  const fetchImpl = options?.fetch ?? fetch
  const localScopes = options?.localScopes ?? []
  const includeLockfile = options?.includeLockfile ?? false

  return {
    readDependencies(ref: string): NpmDeclaredDependency[] {
      const manifests = npmManifestDependencies(ref, git)
      return includeLockfile ? [...manifests, ...npmLockDependencies(ref, git)] : manifests
    },
    async firstPublishedMs(name: string): Promise<number> {
      const response = await fetchImpl(`https://registry.npmjs.org/${registryName(name)}`)
      if (!response.ok) throw new Error(`npm registry returned ${response.status} for ${name}`)
      const body = (await response.json()) as { time?: Record<string, string> }
      return firstPublishedMsFromNpm(body.time ?? {})
    },
    isLocal(name: string, version: string): boolean {
      if (localScopes.some((scope) => name.startsWith(scope))) return true
      return ["workspace:", "file:", "link:"].some((prefix) => version.startsWith(prefix))
    },
  }
}
