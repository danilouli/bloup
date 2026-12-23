# Rules

Every rule in this file has one owner. Skills link here and do not repeat this table.
Workflow numbers live in `bloup.config.json`. Quality limits live in `.bloup/traits/config.json`.
This file names the setting and does not copy its value.

The core (`@bloupdev/core`) knows atoms, scopes, traits, the scan, and the runner.
The recipes (`@bloupdev/ts-recommended`, `@bloupdev/vue`, `@bloupdev/ts-fullstack-webapp`, `@bloupdev/ts-fullstack-webapp-nuxt`) supply the shape traits, bonds, quality, integration, mutation, and ESLint presets.
`@bloupdev/merge-gate` supplies the trait-driven auto-merge gate (`critical` trait), dependency policy engine, and PR stage checks.
The recipes and `@bloupdev/core` do not carry the family table.

`atom-shapes.json`, the structure grammar, and the presets are retired.
`@bloup/architecture-rulesets` is retired. Do not re-add those checks.
`ruleset.json` files remain as data for a follow-up.
The retired steps are `structure`, `rulesets`, `presets`, `complexity`, `unit-coverage`, `int-coverage`, `duplication`, `usage-injections`, `closure`, and `connector`.
The `check-structure` command and the `check:quality` command are retired with them.

## Owners

| Rule | Owner |
| --- | --- |
| Shape and structure. The `atom-shapes` registry and the structure grammar are retired. | Recipe shape traits (`function`, `vue-component`, `schema`, `types`, `constants`) and the `domain` trait, plus the strict root scope (`strictSourceFiles` in `bloup.scope.ts`), through the `bloup check` step |
| Unit coverage. The `unit-coverage` step is retired. | `npm run bloup:quality -- --base <base>` |
| Integration coverage. The `int-coverage` step is retired. | `npm run bloup:integration` (atoms and bonds). Validate runs it as `recipe integration` |
| Mutation | The kept mutation guard: `npm run check:mutations` and the `mutation proof and replay` step. Recipe proofs use the same proof shape and are replayable by that guard |
| Complexity, size, and duplication | fallow, through `bloup:quality`. The `check:quality` command is retired |
| maxParams, eval, code generation, builtin overrides, forbidden modules | The recipe ESLint config, `@bloupdev/ts-recommended/eslint` (and `@bloupdev/ts-fullstack-webapp/eslint`), applied from `eslint.config.js` |
| Barrel, protected capability import, reserved literals, env allowlist, capability globals, capability core imports | App ESLint overrides in `eslint.config.js` |
| Family direction, closure, and connector. The `closure` and `connector` steps are retired. | Enola constraints in `enola/constraints/dependencies.yaml`, the blocking `enola constraints` step (`npm run report:enola -- <base>`) |
| Injection types. The `usage-injections` step is retired. | The root scope's `injectionsArePorts` |
| Internal privacy and visibility rules | The root scope's `bondVisibility` |
| Scenarios | `npm run bloup:scenarios` |
| Test-first, test lock, backlog, whitelist, capabilities, auto-merge, timeouts, protected and reachable changes | The workflow guards, kept |
| `implementation-satisfies`, `domain-duplicates-driver` | App-level kept checks in `packages/guards/architecture-validate/validate.ts`, until a follow-up |

`bloup:quality` reads `.bloup/.cache/traits.json`. Validate writes that cache with `bloup check traits` before `recipe quality`. A missing cache fails quality.

## Test lock and the domain trait

When `lump.lockTestsInImpl` is on, `impl`, `directImpl`, and CI refuse deleting a test file.
The test lock leaves a domain's `int.test.ts` and files under `int.test/` to the domain trait: those deletions are not refused here.
The domain trait in `.bloup/traits/domain.ts` records a missing `int.test.ts`, and the strict root scope reports it.

## Guard split

Workflow guards live in `packages/guards/architecture-sdlc` and `packages/guards/architecture-validate`.
`validate` also runs `bloup check`, the recipe commands, ESLint, and the blocking Enola step.
Project checks a consumer adds live in `packages/guards/bloupexp-*` and are listed in `bloup.config.json` under `guards.project`.

Order: the architecture steps whose `stages` include the stage, in declared order, then every project check. Project checks only add problems. They cannot skip, reorder, weaken, or reuse the `name` of an architecture check.

## Check contract

Illustrative shape. The runner is `packages/guards/architecture-validate/validate.ts`. The `GuardCheck` type is exported from `@bloup/architecture-sdlc`.

```ts
type GuardStage = "testImpl" | "impl" | "directImpl" | "ci"
type GuardContext = {
  stage: GuardStage
  ticketDir: string | null
  base: string
  changes: FileChange[]
  config: WorkflowConfig
  root: string
}
type GuardCheck = {
  name: string
  stages: GuardStage[]
  advisory?: boolean
  run: (context: GuardContext) => string[] | Promise<string[]>
}
```

An advisory check prints its problems and never fails the stage. Checked by the validation runner.

## Workflow config

`bloup.config.json` is the locked workflow config. `readWorkflowConfig` refuses an unknown key or an out-of-range value, so a typo cannot switch a check off. Checked by `readWorkflowConfig`.

`quality.*` and `structure.*` are not workflow settings. `structure.maxDepth` and `structure.privateIntTest` are retired with the structure grammar. Quality limits are the `quality` object in `.bloup/traits/config.json`.

| Setting | Controls |
| --- | --- |
| `autoMerge.enabled`, `autoMerge.method` | Whether CI enables GitHub auto-merge on a clean, validated pull request, and with which merge method. Keep `rebase`: the history stays linear, and each commit keeps its `LUMP: <lump> - <context>` message. |
| `lump.maxAttempts` | Validations per stage. The last failure writes `blow-up.json`, then the Lump commits and pushes so the branch is kept for a human. |
| `lump.baseBranches` | Branches a worktree is diffed against. The closest merge-base wins; `BLOUP_BASE_REF` overrides it. |
| `lump.lockTestsInImpl` | Whether `impl` may delete an existing test. An edit is allowed. A domain's `int.test.ts` and `int.test/` files are left to the domain trait. |
| `mutation.*` | Mutants per atom, minimum mutation score and kills, repairs per survivor, and kills replayed by `verify`. `mutation.enabled: false` and `mutation.replayKills: 0` are the opt-outs. |
| `test.fileTimeoutMs` | Per-file test deadline passed to Node's `--test-timeout`. |
| `guards.project` | Workspace package names under `packages/guards/bloupexp-*` whose default export is `GuardCheck[]`. |
| `protectedPaths`, `protectedChanges` | What cannot auto-merge, and what cannot be modified or deleted. |
| `capabilities.envAllowlist`, `capabilities.forbiddenModules`, `capabilities.reservedLiterals` | The only `process.env` names product code may read, the modules it may not import, and the strings it may not contain. |

## Guardrails

Locked when a change would let an agent move its own goalposts, or do something irreversible: checks, agent instructions, secrets, money.

| Kind | Meaning |
| --- | --- |
| locked path | Any change needs a human accept |
| add-only | Adding is free; modifying or deleting needs an accept |
| exception | An open hole in a locked path (for example backlog items under `.lumpcode/`) |
| reachable | An atom that locked code runs, found by the import graph (`core/extensions`) |

Source of truth for the gate is `protectedPaths` in `bloup.config.json`. CI labels a matching PR `needs-accept` and blocks auto-merge. Green proves safety and the ceilings: no rule bypassed, no limit exceeded. It never proves intent. Checked by the protected-path gate (`npm run check:auto-merge -- <base> [head]`).

### What is guarded (target)

| Area | Examples |
| --- | --- |
| Architecture rules | `packages/guards/**` (locked); `packages/**/ruleset.json` (add-only, data for a follow-up); root tsconfig, package.json, turbo, lint base configs; `packages/{capabilities,drivers,connectors}/**`; `core/extensions/**` (reachable); `.bloup/traits/**` and `**/bloup.scope.ts`. The `atom-shapes` registry and the structure grammar are retired |
| Quality gates | Limits in `.bloup/traits/config.json`; proofs `test-first.json`, `mutation-proof.json`. An agent never edits a limit or a proof |
| Dependency policy | `whitelist.json` (locked); a capability-only / connector-only version bump needs an accept |
| Agent instructions | `AGENTS.md`; architecture and validation skills; selected memory files |
| Workflow and CI | `.lumpcode/**` (with exceptions below); `.github/**`, `.cursor/**`; `.dyod.json`, guardrails config; secrets example, writer, vault workflow; `CAPABILITIES_DEMANDS.md` (add-only for the demand file's usual flow) |

## Protected paths

A change to a path matching `protectedPaths` cannot auto-merge.
A path matching `protectedChanges`, such as an existing `ruleset.json`, cannot be modified or deleted; adding one for a new package can merge.
`.lumpcode/**` is on that list. Anything under `.lumpcode/lumps/<lump>/backlogItems/` can still auto-merge. A `.md` or `.txt` file directly in `.lumpcode/lumps/<lump>/` can too. Every other file at that root blocks, including `config.ts` and a new `json`, `yml`, or script dropped beside it. `project.json`, `tsconfig.json`, `daemons/`, and `.lumpcode/lumps/_shared/` stay blocked. A file nested outside `backlogItems/` stays blocked. A `blow-up.json` anywhere blocks.
An agent may propose a protected change. A human accept lets it merge. Checked by the protected-path gate.

## Reachable changes

A changed `core/extensions` atom in the runtime reach of a locked family, when the change is not type-only, is a protected change (`needs-accept`) through the protected-path gate. The `reachable` step in `validate` reports it. Closure and connector imports are Enola constraints, in the [owners](#owners) table.

Shared import-graph rules for reachable: resolve workspace names and relative imports through barrels to the atom actually used; reach is transitive; `import type` / `export type` are not runtime edges; type-only means emitted JavaScript is identical before and after.

## Injection checks that stayed

`implementation-satisfies` reports an exported factory in `packages/injectables/*` with no `satisfies X` where `X` is `import type` from `@bloup/core-domain` or `@bloup/driver-*`.
`domain-duplicates-driver` reports an exported object or function type in `packages/core/domain` that is mutually assignable with an exported object or function type from `packages/drivers/*` or `packages/connectors/*`. Primitive aliases and literal unions are skipped.
The `usage-injections` step is retired. Injected port types are the root scope's `injectionsArePorts`.

A technical contract is a type a driver or connector implements or exposes. Drivers and connectors cannot import `core/domain`, so a copy of that shape in `core/domain` is reported. A type no driver or connector uses is a port by definition. Layout wording: [layout.md](../../bloup-architecture/references/layout.md).

## Move-only proof exemption

An atom change is **move-only** when every file of the atom is a git rename and each renamed file is identical or differs only on `import` / `export ... from` lines whose module specifier changed. A domain is move-only when its `int.test.ts` / `int.test/` files follow the same rule and every changed atom in it is move-only. Move-only atoms need no new mutation proof; the required-proof computation prints `move-only: <old path> -> <new path>` for each exemption and skips them. Location-dependent checks still run on the new path. The classifier lives in the `changes` domain (`classifyMoveOnly`); no other check compares renames or import specifiers.

## Languages

TypeScript. An API package and a Nuxt app are still those families. The preset that used to match `ruleset.json` to a family is retired.

## Packages

- npm workspaces under `packages/<family>/…`. Turborepo runs the workspaces.
- A package is allowed when its first published version is at least `minAgeDays` old and the version is stable. Nightly, canary, next, alpha, beta, and rc are refused.
- `whitelist.json` holds three lists. `blacklist` is always refused. `exceptionsList` skips the age and stability checks. Secret-bearing SDKs install only inside connectors / capabilities as the policy allows, and a version change cannot auto-merge. An entry ending in `/*` covers a whole scope.
- Checked by the package-policy gate (`npm run check:packages`, `npm run check:whitelist`).

## Agentic runner

- Lumpcode runs implementation. Every validated stage runs `npm run validate -- <stage> <ticket-dir>`. The Lump, CI, and these docs call tooling only through root npm scripts, so a moved script only changes `package.json`. The tests step skips the test-first tests of another ticket that has no `completedAt` yet (`pendingTestFirstFiles` in `@bloup/architecture-sdlc`); the validated ticket's own tests always run.
- Family direction is the blocking `enola constraints` step. It is not a report-only step.
- `testImpl` always scopes to the changed test files (`*.test.ts`, `int.test/` files) and counts missing code inside the repository or a missing `@bloup/` package as planned. Expect files are indicative: they guide the agent but never scope or gate a stage. `--no-expects` is still accepted for compatibility. Checked by `test-first scope and evidence` / CI replay.

## Capabilities

How to call and propose capabilities is in the `bloup-capabilities` skill. These parts are checked:

- Secrets live in the gitignored connectors secrets file, read by the connectors' boot preload, never in the env. Grouped by connector.
- Capability code has no `process`, no unbound global `fetch` / `Headers` / `Request` / `Response`, no runtime code generation, no write to a global, a built-in prototype, or an imported module object. Those are the recipe ESLint rules and the app ESLint overrides in the [owners](#owners) table.
- A capability imports connectors, drivers, other capabilities, and types from `core/domain`. Product code cannot import a connector. Who may import a connector is an Enola constraint. Product code cannot import `@bloup/connector-secrets`; that name is in `capabilities.forbiddenModules`.
- A change under `packages/capabilities/` needs `CAPABILITIES_DEMANDS.md` in its ticket folder with non-empty `## Why`, `## What changes`, and `## Secrets` sections. Checked by `capability demands`.
- Every app's `start` script runs the connectors' boot preload.
- The protected capability barrel (`@bloup/<capability>/capability` and anything under it) is reserved for imports from another capability. App ESLint overrides refuse it elsewhere.

## Atoms

The `atom-shapes` registry is retired. Shape traits in `.bloup/traits` and `strictSourceFiles` in the root `bloup.scope.ts` are the owner, through `bloup check`.
A declared package entry in `src/` is wiring, not an atom. Core domain stays pure: no ambient I/O.

## Tests

- Unit tests per atom when the shape trait requires them. One `int.test.ts` per domain that holds. The domain trait records it. e2e tests for APIs and main features live under tools.
- Tests run only on the Node major in `.nvmrc`; `npm test`, `npm run check:mutations`, and test-first refuse any other. Every test run passes `test.fileTimeoutMs` to Node's `--test-timeout`. `check:mutations` and test-first also kill the run's whole process group soon after that deadline, so a loop that ignores `SIGTERM` cannot outlive its run, and every test process dies after a CPU-time limit even if its parent is gone. Node 26 does not stop a test stuck in a synchronous loop at `--test-timeout`; in the suite that file dies at the CPU-time limit and is reported as `Timed out after the CPU-time limit: <file> › <test>`. Each timeout is reported as `Timed out after <ms>ms: <file> › <test>`, naming the test that was running (or `outside any test` for a loop at the top level or in a `before` hook). The suite prints those lines last. A mutant whose file is killed counts as killed, and `check:mutations` prints the line before the outcome. A test-first file that times out is refused with that line.
- Typegen check rejects a missing or stale generated entity `typing.ts` without writing files.
- `testImpl` reads `expect.yml` and `expect-tests.yml` when present as guidance; missing ones do not block it.
- `testImpl` may change only test files. Its validation runs each changed test file and records `test-first.json`: a test may fail on behavior, or on a missing module or export that the requirements plan. Any other load failure is refused, and at least one test must fail. Skipped / todo tests are refused from the source.
- In `impl` and `directImpl`, deleting a test file is refused when `lump.lockTestsInImpl` is on, except a domain's `int.test.ts` and `int.test/` files, which the test lock leaves to the domain trait. Editing a test is allowed and discouraged. `test-first.json` must exist when the ticket's workflow has `testImpl`.
- Changed atoms are computed against the merge-base with `lump.baseBranches`. A changed entry or `unit.test.ts` requires its atom. A changed `int.test.ts` requires every atom of its domain. A changed file reached by any domain's `int.test.ts` requires every atom of each domain that reaches it.
- Integration test code may not use dynamic `import()` or `require()`. Production atoms may. That visibility rule is `bondVisibility`.
- Mutation proof: every required mutant until exhaustion, up to `mutation.maxMutants` per atom; survivors retried up to `mutation.maxRepairsPerSurvivor`; verification needs `mutation.minKills` and `mutation.minScore`. When `mutation.enabled` is false, `check:mutations` exits without running a mutant and the proof check passes. When `mutation.replayKills` is `0`, replay runs none. When `mutation.integration` is false, a mutant is judged by the atom's unit test only. Move-only atoms are exempt. `verify` replays up to `mutation.replayKills` recorded kills. Recipe proofs are replayable by this guard.
- When a stage still fails on its last attempt (`lump.maxAttempts`), the Lump writes `blow-up.json`, commits, and pushes. CI labels the pull request `blow-up`.
- A passing test suite does not prove the feature matches its intent.

## Code quality

- Cyclomatic and cognitive complexity, and function size, are fallow limits from `.bloup/traits/config.json`, through `bloup:quality`.
- Each changed logic atom's own `unit.test.ts`, run alone, covers at least `quality.unitCoverage` of that atom's entry, lines and branches. Checked by `bloup:quality`. The `unit-coverage` step is retired. A coverage-ignore pragma in a changed file is refused.
- Integration coverage is atoms and bonds run by `bloup:integration`. The `int-coverage` step is retired.
- A function has at most `quality.maxParams` parameters where the recipe ESLint config applies `max-params`. The app ESLint config turns that limit off for capabilities.
- `ruleset.json` remains beside each workspace. The `rulesets` and `presets` steps are retired.
- Product ESLint refuses `process.env` names outside `capabilities.envAllowlist`, imports in `capabilities.forbiddenModules`, strings in `capabilities.reservedLiterals`, runtime code generation, and writes to globals or built-in prototypes. See the [owners](#owners) table for which file holds which rule.
- ESLint checks `max-lines` and `max-len` from `eslint.config.js`. Validate runs the `eslint` step for every stage and CI. `npm run lint` runs that config.
- A clone blocks through fallow in `bloup:quality` when a copy is in the diff since the base. The `duplication` step is retired.

## Where the checks run

| When | What |
| --- | --- |
| `testImpl` | `npm run validate -- testImpl <ticket-dir>`: test-first scope and evidence, then ESLint |
| `impl` and `directImpl` | Backlog, typecheck, typecheck lumps, entity typings, tests, `bloup check`, reachable, `implementation-satisfies`, `domain-duplicates-driver`, `bloup check traits`, `recipe quality`, `recipe scenarios`, `recipe integration` on the base, ESLint, blocking `enola constraints`, skipped tests, test lock, test-first evidence, capability demands, `mutation proof and replay` |
| Every pull request (CI) | Workflow and config from the **base** branch. Protected-path gate (`npm run check:auto-merge`), package policy (`npm run check:whitelist`), then `npm run validate -- ci --base <merge-base>`. A pull request that only carries test-first evidence runs backlog, ESLint, and test-first replay. Otherwise CI runs the same static steps, with `recipe integration` on the whole tree, plus test lock and replay of test-first and mutation proofs |
| Merge | All green and no protected path → auto-merge. Protected path → `needs-accept`. Failed check → `validation-failed`. Lump gave up → `blow-up`. A capabilities demand on a PR into `main` or `feature/*` → `needs-accept` |

One command everywhere: `npm run validate -- <stage> <ticket-dir>`. Run it locally before pushing; each lump stage runs it; CI runs it again. The Lump produces the proofs; CI replays them. Agents can only push to `lump/*` and create `feature/*`: no merge, approve, label, accept, or settings rights. Fails `lump.maxAttempts` times → `blow-up.json`.
