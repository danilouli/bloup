function covers(scopePath: string, file: string): boolean {
  return scopePath === "" || file === scopePath || file.startsWith(`${scopePath}/`)
}

export function ownerScope(scopePaths: readonly string[], file: string): string {
  let owner = ""
  for (const scopePath of scopePaths) {
    if (covers(scopePath, file) && scopePath.length > owner.length) owner = scopePath
  }
  return owner
}
