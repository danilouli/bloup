const anyDirs = "\u0000"
const anyPath = "\u0001"

export function patternRegex(pattern: string): RegExp {
  const source = pattern
    .replace(/[.+^${}()|[\]\\?]/g, "\\$&")
    .replace(/\*\*\//g, anyDirs)
    .replace(/\*\*/g, anyPath)
    .replace(/\*/g, "[^/]*")
    .replaceAll(anyDirs, "(?:.*/)?")
    .replaceAll(anyPath, ".*")
  return new RegExp(`^${source}$`)
}

export function matchesPattern(file: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => patternRegex(pattern).test(file))
}
