# @bloupdev/merge-gate

Trait-driven auto-merge gate, language-agnostic dependency policy engine, and PR stage validation for [`@bloupdev/core`](../core).

## Highlights

- **Trait-driven auto-merge (`createCriticalTrait`, `evaluateTraitAutoMerge`):** Reads `.bloup/.cache/traits.json` from both base and head commits, walks ancestor folders (supporting `autoIgnoreDirectFolderAtomFiles`), enforces `mode: "locked"` and `mode: "add-only"`, honors `typeOnlyExempt`, and catches `blow-up.json`.
- **Language-agnostic dependency policy (`checkPackagesWithAdapter`, `decidePackage`, `lockedVersionsChanged`):** Enforces minimum package age, stability, blacklists, and `lockedOnly` restrictions against critical locations using any `PackageRegistryAdapter` (e.g. `createNpmPackageAdapter` from `@bloupdev/ts-recommended`).
- **PR discipline & stage checks:** `runGuardChecks`, `testFirst`, `testLock`, `proposals` demand verification, and git diff / move-only classification.

## License

MIT
